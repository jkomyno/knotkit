import {
  ARRAY_CONTAINER_MAX,
  type ArrayChunk,
  type ChunkSource,
  type ChunkView,
  CHUNK_SIZE,
  CHUNK_WORDS,
  keyStart,
  idKey,
  idLow,
  popcount32,
  selectBit,
  trailingZeros,
  viewHasLow,
} from './chunks'
import type { BitsetKernel } from './kernel'
import { failModified } from './validation'

/** A chunk held as a sorted, duplicate-free array of low ids. */
interface ArrayContainer {
  readonly form: 'array'
  lows: Uint16Array
  count: number
}

/** A chunk held as an 8 KB bitmap. */
interface BitmapContainer {
  readonly form: 'bitmap'
  readonly words: Uint32Array
  count: number
}

type Container = ArrayContainer | BitmapContainer

/** Chunks a `roaring` bitset can hold: one per possible 16-bit key. */
const MAX_KEY_COUNT = CHUNK_SIZE

/** The cardinality below which a bitmap container becomes an array again. */
const DEMOTE_MAX = ARRAY_CONTAINER_MAX >>> 1

/** Initial capacity of the chunk-key directory. */
const INITIAL_KEYS = 16

/**
 * Chunked containers: one 65,536-id chunk per occupied key, each an array below
 * the Roaring crossover and a bitmap above it.
 *
 * The container form always follows from the cardinality on the way out, so a
 * decoded or in-memory form never has to be trusted: a chunk with
 * {@link ARRAY_CONTAINER_MAX} ids or fewer is an array, more than that is a
 * bitmap. In memory a bitmap demotes back to an array below
 * {@link DEMOTE_MAX} ids, which keeps a mass deletion from leaving 8 KB behind
 * for a handful of ids.
 *
 * @returns The `roaring` container kernel.
 */
export function createRoaringStorage(): BitsetKernel {
  let keys = new Uint16Array(INITIAL_KEYS)
  let containers: Container[] = []
  let keyCount = 0
  let size = 0
  let version = 0
  let mask = new Uint32Array(0)

  const findIndex = (key: number): number => {
    let lo = 0
    let hi = keyCount - 1
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1
      const found = keys[mid]
      if (found === key) return mid
      if (found < key) lo = mid + 1
      else hi = mid - 1
    }

    return -1
  }

  const insertionIndex = (key: number): number => {
    let lo = 0
    let hi = keyCount
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (keys[mid] < key) lo = mid + 1
      else hi = mid
    }

    return lo
  }

  const growKeys = (): void => {
    let length = keys.length * 2
    if (length > MAX_KEY_COUNT) length = MAX_KEY_COUNT
    const grown = new Uint16Array(length)
    grown.set(keys)
    keys = grown
  }

  const insertKeyAt = (index: number, key: number, container: Container): void => {
    if (keyCount === keys.length) growKeys()
    keys.copyWithin(index + 1, index, keyCount)
    keys[index] = key
    containers.splice(index, 0, container)
    keyCount += 1
  }

  const removeKeyAt = (index: number): void => {
    keys.copyWithin(index, index + 1, keyCount)
    containers.splice(index, 1)
    keyCount -= 1
  }

  const ensureKey = (key: number): { readonly index: number; readonly container: Container } => {
    const found = findIndex(key)
    if (found !== -1) return { index: found, container: containers[found] }
    const index = insertionIndex(key)
    const container = createArrayContainer()
    insertKeyAt(index, key, container)
    return { index, container }
  }

  const ids = function* ids(): Generator<number, undefined, undefined> {
    const expected = version
    for (let index = 0; index < keyCount; index += 1) {
      const key = keys[index]
      const container = containers[index]
      if (container.form === 'array') {
        for (let low = 0; low < container.count; low += 1) {
          if (version !== expected) failModified()
          yield keyStart(key) + container.lows[low]
        }
      } else {
        for (let word = 0; word < CHUNK_WORDS; word += 1) {
          let bits = container.words[word]
          while (bits !== 0) {
            if (version !== expected) failModified()
            const bit = trailingZeros(bits)
            yield keyStart(key) + word * 32 + bit
            bits &= bits - 1
          }
        }
      }
    }

    return undefined
  }

  const addLowAt = (index: number, low: number): boolean => {
    const container = containers[index]
    if (container.form === 'array') {
      if (!arrayInsert(container, low)) return false
      if (container.count > ARRAY_CONTAINER_MAX) containers[index] = promote(container)
    } else if (!bitmapAdd(container, low)) {
      return false
    }

    return true
  }

  const deleteLowAt = (index: number, low: number): boolean => {
    const container = containers[index]
    const deleted = container.form === 'array' ? arrayDelete(container, low) : bitmapDelete(container, low)
    if (!deleted) return false

    if (container.count === 0) {
      removeKeyAt(index)
    } else if (container.form === 'bitmap' && container.count <= DEMOTE_MAX) {
      containers[index] = demote(container)
    }

    return true
  }

  const scratchMask = (view: ArrayChunk): Uint32Array => {
    if (mask.length !== CHUNK_WORDS) mask = new Uint32Array(CHUNK_WORDS)
    else mask.fill(0)

    for (let index = 0; index < view.cardinality; index += 1) {
      const low = view.lows[index]
      mask[low >>> 5] |= 1 << (low & 31)
    }

    return mask
  }

  const setRangeInChunk = (key: number, lowStart: number, lowEnd: number): number => {
    if (lowEnd <= lowStart) return 0
    const span = lowEnd - lowStart
    if (span <= ARRAY_CONTAINER_MAX) {
      const { index } = ensureKey(key)
      let added = 0
      for (let low = lowStart; low < lowEnd; low += 1) {
        if (addLowAt(index, low)) added += 1
      }

      return added
    }

    const { index, container } = ensureKey(key)
    const bitmap = container.form === 'bitmap' ? container : promote(container)
    containers[index] = bitmap
    let added = 0
    const firstWord = lowStart >>> 5
    const lastWord = (lowEnd - 1) >>> 5
    for (let word = firstWord; word <= lastWord; word += 1) {
      const lowBit = word === firstWord ? lowStart & 31 : 0
      const highBit = word === lastWord ? (lowEnd - 1) & 31 : 31
      const run = (0xffff_ffff >>> (31 - highBit)) & (0xffff_ffff << lowBit)
      const before = bitmap.words[word]
      const after = before | run
      if (after === before) continue
      added += popcount32(after & ~before)
      bitmap.words[word] = after
    }

    bitmap.count += added
    return added
  }

  const clearRangeInChunk = (key: number, lowStart: number, lowEnd: number): number => {
    const index = findIndex(key)
    if (index === -1 || lowEnd <= lowStart) return 0
    const container = containers[index]
    let deleted = 0

    if (container.form === 'array') {
      let write = 0
      for (let read = 0; read < container.count; read += 1) {
        const low = container.lows[read]
        if (low >= lowStart && low < lowEnd) {
          deleted += 1
          continue
        }

        container.lows[write] = low
        write += 1
      }

      container.count = write
    } else {
      const firstWord = lowStart >>> 5
      const lastWord = (lowEnd - 1) >>> 5
      for (let word = firstWord; word <= lastWord; word += 1) {
        const lowBit = word === firstWord ? lowStart & 31 : 0
        const highBit = word === lastWord ? (lowEnd - 1) & 31 : 31
        const run = (0xffff_ffff >>> (31 - highBit)) & (0xffff_ffff << lowBit)
        const before = container.words[word]
        const after = before & ~run
        if (after === before) continue
        deleted += popcount32(before & run)
        container.words[word] = after
      }

      container.count -= deleted
    }

    if (container.count === 0) removeKeyAt(index)
    else if (container.form === 'bitmap' && container.count <= DEMOTE_MAX) containers[index] = demote(container)

    return deleted
  }

  const source: ChunkSource = {
    get chunkCount(): number {
      return keyCount
    },
    keyAt: (index: number) => keys[index],
    viewAt: (index: number) => containerView(containers[index]),
  }

  return Object.freeze({
    kind: 'roaring' as const,
    version: () => version,
    size: () => size,
    has: (id: number) => {
      const index = findIndex(idKey(id))
      if (index === -1) return false
      const container = containers[index]
      const low = idLow(id)
      return container.form === 'array' ? arrayIndexOf(container, low) !== -1 : bitmapHas(container, low)
    },
    add: (id: number) => {
      const { index } = ensureKey(idKey(id))
      if (!addLowAt(index, idLow(id))) return false
      size += 1
      version += 1
      return true
    },
    delete: (id: number) => {
      const index = findIndex(idKey(id))
      if (index === -1 || !deleteLowAt(index, idLow(id))) return false
      size -= 1
      version += 1
      return true
    },
    addRange: (start: number, end: number) => {
      if (start === end) return 0
      const firstKey = idKey(start)
      const lastKey = idKey(end - 1)
      let added = 0
      for (let key = firstKey; key <= lastKey; key += 1) {
        const lowStart = key === firstKey ? idLow(start) : 0
        const lowEnd = key === lastKey ? idLow(end - 1) + 1 : CHUNK_SIZE
        added += setRangeInChunk(key, lowStart, lowEnd)
      }

      if (added !== 0) {
        size += added
        version += 1
      }

      return added
    },
    deleteRange: (start: number, end: number) => {
      if (start === end) return 0
      const firstKey = idKey(start)
      const lastKey = idKey(end - 1)
      let deleted = 0
      for (let key = firstKey; key <= lastKey; key += 1) {
        const lowStart = key === firstKey ? idLow(start) : 0
        const lowEnd = key === lastKey ? idLow(end - 1) + 1 : CHUNK_SIZE
        deleted += clearRangeInChunk(key, lowStart, lowEnd)
      }

      if (deleted !== 0) {
        size -= deleted
        version += 1
      }

      return deleted
    },
    clear: () => {
      keys = new Uint16Array(INITIAL_KEYS)
      containers = []
      keyCount = 0
      size = 0
      version += 1
    },
    ids,
    rank: (id: number) => {
      const key = idKey(id)
      const low = idLow(id)
      let total = 0
      for (let index = 0; index < keyCount; index += 1) {
        const chunkKey = keys[index]
        if (chunkKey > key) break
        const container = containers[index]
        total += chunkKey < key ? container.count : containerRank(container, low)
      }

      return total
    },
    at: (index: number) => {
      let remaining = index
      for (let chunk = 0; chunk < keyCount; chunk += 1) {
        const container = containers[chunk]
        if (remaining < container.count) return keyStart(keys[chunk]) + containerLowAt(container, remaining)
        remaining -= container.count
      }

      return -1
    },
    ceiling: (bound: number) => {
      if (bound >= keyStart(CHUNK_SIZE)) return undefined
      const key = idKey(bound)
      const low = idLow(bound)
      let index = insertionIndex(key)
      while (index < keyCount) {
        const chunkKey = keys[index]
        const container = containers[index]
        if (chunkKey > key) return keyStart(chunkKey) + containerLowAt(container, 0)

        const found = containerCeiling(container, low)
        if (found !== undefined) return keyStart(chunkKey) + found
        index += 1
      }

      return undefined
    },
    source: () => source,
    applyChunkUnion: (key: number, view: ChunkView) => {
      if (view.form === 'array') {
        const { index } = ensureKey(key)
        let added = 0
        for (let position = 0; position < view.cardinality; position += 1) {
          if (addLowAt(index, view.lows[position])) added += 1
        }

        if (added !== 0) {
          size += added
          version += 1
        }

        return added
      }

      const { index, container } = ensureKey(key)
      const bitmap = container.form === 'bitmap' ? container : promote(container)
      containers[index] = bitmap
      let added = 0
      for (let word = 0; word < view.words.length; word += 1) {
        const before = bitmap.words[word]
        const after = before | view.words[word]
        if (after === before) continue
        added += popcount32(after & ~before)
        bitmap.words[word] = after
      }

      if (added !== 0) {
        bitmap.count += added
        size += added
        version += 1
      }

      return added
    },
    applyChunkIntersect: (key: number, view: ChunkView) => {
      const index = findIndex(key)
      if (index === -1) return 0
      const container = containers[index]
      let deleted = 0

      if (container.form === 'array') {
        let write = 0
        for (let read = 0; read < container.count; read += 1) {
          const low = container.lows[read]
          if (!viewHasLow(view, low)) {
            deleted += 1
            continue
          }

          container.lows[write] = low
          write += 1
        }

        container.count = write
      } else {
        const allowed = view.form === 'bitmap' ? view.words : scratchMask(view)
        for (let word = 0; word < CHUNK_WORDS; word += 1) {
          const allow = word < allowed.length ? allowed[word] : 0
          const before = container.words[word]
          const after = before & allow
          if (after === before) continue
          deleted += popcount32(before & ~after)
          container.words[word] = after
        }

        container.count -= deleted
      }

      if (deleted !== 0) {
        size -= deleted
        version += 1
        if (container.count === 0) removeKeyAt(index)
        else if (container.form === 'bitmap' && container.count <= DEMOTE_MAX) containers[index] = demote(container)
      }

      return deleted
    },
    applyChunkDelete: (key: number, view: ChunkView) => {
      const index = findIndex(key)
      if (index === -1) return 0
      const container = containers[index]
      let deleted = 0

      if (container.form === 'array') {
        let write = 0
        for (let read = 0; read < container.count; read += 1) {
          const low = container.lows[read]
          if (viewHasLow(view, low)) {
            deleted += 1
            continue
          }

          container.lows[write] = low
          write += 1
        }

        container.count = write
      } else {
        const drop = view.form === 'bitmap' ? view.words : scratchMask(view)
        for (let word = 0; word < CHUNK_WORDS; word += 1) {
          const dropped = word < drop.length ? drop[word] : 0
          const before = container.words[word]
          const after = before & ~dropped
          if (after === before) continue
          deleted += popcount32(before & ~after)
          container.words[word] = after
        }

        container.count -= deleted
      }

      if (deleted !== 0) {
        size -= deleted
        version += 1
        if (container.count === 0) removeKeyAt(index)
        else if (container.form === 'bitmap' && container.count <= DEMOTE_MAX) containers[index] = demote(container)
      }

      return deleted
    },
    dropChunksNotIn: (keep: ReadonlySet<number>) => {
      let deleted = 0
      for (let index = keyCount - 1; index >= 0; index -= 1) {
        if (keep.has(keys[index])) continue
        deleted += containers[index].count
        removeKeyAt(index)
      }

      if (deleted !== 0) {
        size -= deleted
        version += 1
      }

      return deleted
    },
  })
}

function createArrayContainer(): ArrayContainer {
  return { form: 'array', lows: new Uint16Array(4), count: 0 }
}

function arrayIndexOf(container: ArrayContainer, low: number): number {
  let lo = 0
  let hi = container.count - 1
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1
    const found = container.lows[mid]
    if (found === low) return mid
    if (found < low) lo = mid + 1
    else hi = mid - 1
  }

  return -1
}

function arrayInsert(container: ArrayContainer, low: number): boolean {
  let lo = 0
  let hi = container.count
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (container.lows[mid] < low) lo = mid + 1
    else hi = mid
  }

  if (lo < container.count && container.lows[lo] === low) return false
  if (container.count === container.lows.length) {
    const grown = new Uint16Array(container.lows.length * 2)
    grown.set(container.lows)
    container.lows = grown
  }

  container.lows.copyWithin(lo + 1, lo, container.count)
  container.lows[lo] = low
  container.count += 1
  return true
}

function arrayDelete(container: ArrayContainer, low: number): boolean {
  const at = arrayIndexOf(container, low)
  if (at === -1) return false
  container.lows.copyWithin(at, at + 1, container.count)
  container.count -= 1
  return true
}

function bitmapHas(container: BitmapContainer, low: number): boolean {
  return (container.words[low >>> 5] & (1 << (low & 31))) !== 0
}

function bitmapAdd(container: BitmapContainer, low: number): boolean {
  const word = low >>> 5
  const bit = 1 << (low & 31)
  if ((container.words[word] & bit) !== 0) return false
  container.words[word] |= bit
  container.count += 1
  return true
}

function bitmapDelete(container: BitmapContainer, low: number): boolean {
  const word = low >>> 5
  const bit = 1 << (low & 31)
  if ((container.words[word] & bit) === 0) return false
  container.words[word] &= ~bit
  container.count -= 1
  return true
}

function promote(container: ArrayContainer): BitmapContainer {
  const bitmap: BitmapContainer = { form: 'bitmap', words: new Uint32Array(CHUNK_WORDS), count: container.count }
  for (let index = 0; index < container.count; index += 1) {
    const low = container.lows[index]
    bitmap.words[low >>> 5] |= 1 << (low & 31)
  }

  return bitmap
}

function demote(container: BitmapContainer): ArrayContainer {
  const array: ArrayContainer = { form: 'array', lows: new Uint16Array(Math.max(4, container.count)), count: 0 }
  let write = 0
  for (let word = 0; word < CHUNK_WORDS; word += 1) {
    let bits = container.words[word]
    while (bits !== 0) {
      array.lows[write] = word * 32 + trailingZeros(bits)
      write += 1
      bits &= bits - 1
    }
  }

  array.count = write
  return array
}

function containerRank(container: Container, low: number): number {
  if (container.form === 'array') {
    let lo = 0
    let hi = container.count
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (container.lows[mid] <= low) lo = mid + 1
      else hi = mid
    }

    return lo
  }

  const word = low >>> 5
  let total = 0
  for (let index = 0; index < word; index += 1) total += popcount32(container.words[index])
  return total + popcount32(container.words[word] & (0xffff_ffff >>> (31 - (low & 31))))
}

function containerLowAt(container: Container, rank: number): number {
  if (container.form === 'array') return container.lows[rank]

  let remaining = rank
  for (let word = 0; word < CHUNK_WORDS; word += 1) {
    const bits = popcount32(container.words[word])
    if (remaining < bits) return word * 32 + selectBit(container.words[word], remaining)
    remaining -= bits
  }

  return -1
}

function containerCeiling(container: Container, low: number): number | undefined {
  if (container.form === 'array') {
    let lo = 0
    let hi = container.count
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (container.lows[mid] < low) lo = mid + 1
      else hi = mid
    }

    return lo < container.count ? container.lows[lo] : undefined
  }

  let word = low >>> 5
  let bits = container.words[word] & (0xffff_ffff << (low & 31))
  while (bits === 0) {
    word += 1
    if (word >= CHUNK_WORDS) return undefined
    bits = container.words[word]
  }

  return word * 32 + trailingZeros(bits)
}

function containerView(container: Container): ChunkView {
  if (container.form === 'array') {
    return { form: 'array', lows: container.lows.subarray(0, container.count), cardinality: container.count }
  }

  return { form: 'bitmap', words: container.words, cardinality: container.count }
}

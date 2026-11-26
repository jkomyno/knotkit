import {
  ARRAY_CONTAINER_MAX,
  type ArrayChunk,
  type ChunkSource,
  type ChunkView,
  CHUNK_SIZE,
  CHUNK_WORDS,
  keyStart,
  forEachViewLow,
  highestBit,
  foldChunks,
  idKey,
  idLow,
  idRunSource,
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
 * Below this many occupied keys a binary search over the directory is a handful
 * of steps, so no key table is built; below half of it an existing table is dropped.
 */
const SLOTS_MIN_KEYS = 16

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
  /** `slots[key]` is the directory index of `key` when `keys` agrees there; stale entries are rejected by that check. */
  let slots: Uint16Array | undefined

  const findIndex = (key: number): number => {
    if (slots !== undefined) {
      if (key >= slots.length) {
        return -1
      }

      const index = slots[key]

      return index < keyCount && keys[index] === key ? index : -1
    }

    let lo = 0
    let hi = keyCount - 1

    while (lo <= hi) {
      const mid = (lo + hi) >>> 1
      const found = keys[mid]

      if (found === key) {
        return mid
      }

      if (found < key) {
        lo = mid + 1
      } else {
        hi = mid - 1
      }
    }

    return -1
  }
  const insertionIndex = (key: number): number => {
    let lo = 0
    let hi = keyCount

    while (lo < hi) {
      const mid = (lo + hi) >>> 1

      if (keys[mid] < key) {
        lo = mid + 1
      } else {
        hi = mid
      }
    }

    return lo
  }
  const growKeys = (): void => {
    let length = keys.length * 2

    if (length > MAX_KEY_COUNT) {
      length = MAX_KEY_COUNT
    }

    const grown = new Uint16Array(length)

    grown.set(keys)
    keys = grown
  }
  /** Point the table at every key from directory index `from` on, after a shift moved them. */
  const reslot = (from: number): void => {
    if (slots === undefined) {
      return
    }

    for (let index = from; index < keyCount; index += 1) {
      slots[keys[index]] = index
    }
  }
  /**
   * Build, grow, or drop the direct key table.
   *
   * The table holds one 16-bit directory index per key up to the highest occupied
   * key, so a lookup is one indexed read instead of a binary search with a
   * mispredicted branch per step. It is built only while it costs no more than
   * the ids themselves at their most compact (two bytes each): `highest key + 1`
   * at most `size`. A handful of far ids therefore never pays for the span, and
   * the factor-of-two gap before dropping keeps a set hovering at the line from
   * rebuilding on every write.
   */
  const tuneSlots = (): void => {
    const span = keyCount === 0 ? 0 : keys[keyCount - 1] + 1

    if (slots === undefined) {
      if (keyCount < SLOTS_MIN_KEYS || span > size) {
        return
      }

      slots = new Uint16Array(span)
      reslot(0)
    } else if (keyCount < SLOTS_MIN_KEYS / 2 || span > 2 * size) {
      slots = undefined
    }
  }
  /** Widen the table so `key` has a slot; called before the key is used for a lookup. */
  const growSlots = (key: number): void => {
    if (slots === undefined || key < slots.length) {
      return
    }

    slots = new Uint16Array(Math.min(MAX_KEY_COUNT, Math.max(key + 1, slots.length * 2)))
    reslot(0)
  }
  const insertKeyAt = (index: number, key: number, container: Container): void => {
    if (keyCount === keys.length) {
      growKeys()
    }

    keys.copyWithin(index + 1, index, keyCount)
    keys[index] = key
    containers.splice(index, 0, container)
    keyCount += 1

    if (slots !== undefined && key >= slots.length) {
      growSlots(key)
    } else {
      reslot(index)
    }
  }
  const removeKeyAt = (index: number): void => {
    keys.copyWithin(index, index + 1, keyCount)
    containers.splice(index, 1)
    keyCount -= 1
    reslot(index)
  }
  /** The directory index of `key`, inserting an empty array container when it is absent. */
  const ensureKey = (key: number): number => {
    const found = findIndex(key)

    if (found !== -1) {
      return found
    }

    const index = insertionIndex(key)

    insertKeyAt(index, key, createArrayContainer())
    return index
  }
  const ids = function* ids(expected: number): Generator<number, undefined, undefined> {
    for (let index = 0; index < keyCount; index += 1) {
      const key = keys[index]
      const container = containers[index]

      if (container.form === 'array') {
        for (let low = 0; low < container.count; low += 1) {
          if (version !== expected) {
            failModified()
          }

          yield keyStart(key) + container.lows[low]
        }
      } else {
        for (let word = 0; word < CHUNK_WORDS; word += 1) {
          let bits = container.words[word]

          while (bits !== 0) {
            if (version !== expected) {
              failModified()
            }

            const bit = trailingZeros(bits)

            yield keyStart(key) + word * 32 + bit
            bits &= bits - 1
          }
        }
      }
    }

    if (version !== expected) {
      failModified()
    }

    return undefined
  }
  const addLowAt = (index: number, low: number): boolean => {
    const container = containers[index]

    if (container.form === 'array') {
      if (!arrayInsert(container, low)) {
        return false
      }

      if (container.count > ARRAY_CONTAINER_MAX) {
        containers[index] = promote(container)
      }
    } else if (!bitmapAdd(container, low)) {
      return false
    }

    return true
  }
  /**
   * Union one chunk's ids into the container at `index`, returning the number
   * added. An array container stays an array whenever the union can still fit
   * the crossover, merging both sorted runs in one pass; only a union that may
   * exceed it promotes. A sparse `dense` chunk therefore lands as a small array,
   * not as an 8 KB bitmap.
   */
  const unionAt = (index: number, view: ChunkView): number => {
    const container = containers[index]

    if (container.form === 'array' && container.count + view.cardinality <= ARRAY_CONTAINER_MAX) {
      const merged = mergeArray(container, view)

      containers[index] = merged
      return merged.count - container.count
    }

    const bitmap = container.form === 'bitmap' ? container : promote(container)

    containers[index] = bitmap

    if (view.form === 'array') {
      let added = 0

      for (let position = 0; position < view.cardinality; position += 1) {
        if (bitmapAdd(bitmap, view.lows[position])) {
          added += 1
        }
      }

      return added
    }

    let added = 0

    for (let word = 0; word < view.words.length; word += 1) {
      const before = bitmap.words[word]
      const after = before | view.words[word]

      if (after === before) {
        continue
      }

      added += popcount32(after & ~before)
      bitmap.words[word] = after
    }

    bitmap.count += added
    return added
  }
  const deleteLowAt = (index: number, low: number): boolean => {
    const container = containers[index]
    const deleted = container.form === 'array' ? arrayDelete(container, low) : bitmapDelete(container, low)

    if (!deleted) {
      return false
    }

    if (container.count === 0) {
      removeKeyAt(index)
    } else if (container.form === 'bitmap' && container.count <= DEMOTE_MAX) {
      containers[index] = demote(container)
    }

    return true
  }
  const scratchMask = (view: ArrayChunk): Uint32Array => {
    if (mask.length !== CHUNK_WORDS) {
      mask = new Uint32Array(CHUNK_WORDS)
    } else {
      mask.fill(0)
    }

    for (let index = 0; index < view.cardinality; index += 1) {
      const low = view.lows[index]

      mask[low >>> 5] |= 1 << (low & 31)
    }

    return mask
  }
  const setRangeInChunk = (key: number, lowStart: number, lowEnd: number): number => {
    if (lowEnd <= lowStart) {
      return 0
    }

    const span = lowEnd - lowStart

    if (span <= ARRAY_CONTAINER_MAX) {
      const lows = new Uint16Array(span)

      for (let offset = 0; offset < span; offset += 1) {
        lows[offset] = lowStart + offset
      }

      return unionAt(ensureKey(key), { form: 'array', lows, cardinality: span })
    }

    const index = ensureKey(key)
    const container = containers[index]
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

      if (after === before) {
        continue
      }

      added += popcount32(after & ~before)
      bitmap.words[word] = after
    }

    bitmap.count += added
    return added
  }
  const clearRangeInChunk = (key: number, lowStart: number, lowEnd: number): number => {
    const index = findIndex(key)

    if (index === -1 || lowEnd <= lowStart) {
      return 0
    }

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

        if (after === before) {
          continue
        }

        deleted += popcount32(before & run)
        container.words[word] = after
      }

      container.count -= deleted
    }

    if (container.count === 0) {
      removeKeyAt(index)
    } else if (container.form === 'bitmap' && container.count <= DEMOTE_MAX) {
      containers[index] = demote(container)
    }

    return deleted
  }
  const source: ChunkSource = {
    get chunkCount(): number {
      return keyCount
    },
    keyAt: (index: number) => keys[index],
    viewAt: (index: number) => containerView(containers[index]),
  }
  const kernel: BitsetKernel = Object.freeze({
    kind: 'roaring' as const,
    version: () => version,
    size: () => size,
    has: (id: number) => {
      const key = id >>> 16

      let index: number

      if (slots !== undefined) {
        if (key >= slots.length) {
          return false
        }

        index = slots[key]

        if (index >= keyCount || keys[index] !== key) {
          return false
        }
      } else {
        index = findIndex(key)

        if (index === -1) {
          return false
        }
      }

      const container = containers[index]
      const low = id & 0xffff

      if (container.form === 'bitmap') {
        return (container.words[low >>> 5] & (1 << (low & 31))) !== 0
      }

      return arrayIndexOf(container, low) !== -1
    },
    add: (id: number) => {
      // Key and low are split inline: these three members are the per-id hot path.
      if (!addLowAt(ensureKey(id >>> 16), id & 0xffff)) {
        return false
      }

      size += 1
      version += 1
      tuneSlots()
      return true
    },
    delete: (id: number) => {
      const index = findIndex(id >>> 16)

      if (index === -1 || !deleteLowAt(index, id & 0xffff)) {
        return false
      }

      size -= 1
      version += 1
      tuneSlots()
      return true
    },
    addRange: (start: number, end: number) => {
      if (start === end) {
        return 0
      }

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
        tuneSlots()
      }

      return added
    },
    deleteRange: (start: number, end: number) => {
      if (start === end) {
        return 0
      }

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
        tuneSlots()
      }

      return deleted
    },
    countRange: (start: number, end: number) => {
      if (start === end) {
        return 0
      }

      const firstKey = idKey(start)
      const lastKey = idKey(end - 1)

      let total = 0

      for (let index = insertionIndex(firstKey); index < keyCount && keys[index] <= lastKey; index += 1) {
        const key = keys[index]
        const container = containers[index]
        const lowStart = key === firstKey ? idLow(start) : 0
        const lowLast = key === lastKey ? idLow(end - 1) : CHUNK_SIZE - 1

        total += containerRank(container, lowLast) - (lowStart === 0 ? 0 : containerRank(container, lowStart - 1))
      }

      return total
    },
    clear: () => {
      keys = new Uint16Array(INITIAL_KEYS)
      containers = []
      keyCount = 0
      size = 0
      version += 1
      slots = undefined
    },
    ids,
    rank: (id: number) => {
      const key = idKey(id)
      const low = idLow(id)
      const index = insertionIndex(key)
      const matched = index < keyCount && keys[index] === key

      // Sum whole containers from whichever end of the directory is nearer.
      if (index < keyCount / 2) {
        let total = 0

        for (let chunk = 0; chunk < index; chunk += 1) {
          total += containers[chunk].count
        }

        return matched ? total + containerRank(containers[index], low) : total
      }

      let above = 0

      for (let chunk = matched ? index + 1 : index; chunk < keyCount; chunk += 1) {
        above += containers[chunk].count
      }

      if (matched) {
        above += containers[index].count - containerRank(containers[index], low)
      }

      return size - above
    },
    atFromEnd: (index: number) => {
      let remaining = index

      for (let chunk = keyCount - 1; chunk >= 0; chunk -= 1) {
        const container = containers[chunk]

        if (remaining < container.count) {
          return keyStart(keys[chunk]) + containerLowAt(container, container.count - 1 - remaining)
        }

        remaining -= container.count
      }

      return -1
    },
    floor: (id: number) => {
      const key = idKey(id)

      let index = insertionIndex(key)

      if (index < keyCount && keys[index] === key) {
        const found = containerFloor(containers[index], idLow(id))

        if (found !== undefined) {
          return keyStart(key) + found
        }
      }

      index -= 1
      return index < 0 ? undefined : keyStart(keys[index]) + containerLast(containers[index])
    },
    at: (index: number) => {
      let remaining = index

      for (let chunk = 0; chunk < keyCount; chunk += 1) {
        const container = containers[chunk]

        if (remaining < container.count) {
          return keyStart(keys[chunk]) + containerLowAt(container, remaining)
        }

        remaining -= container.count
      }

      return -1
    },
    ceiling: (bound: number) => {
      if (bound >= keyStart(CHUNK_SIZE)) {
        return undefined
      }

      const key = idKey(bound)
      const low = idLow(bound)

      let index = insertionIndex(key)

      while (index < keyCount) {
        const chunkKey = keys[index]
        const container = containers[index]

        if (chunkKey > key) {
          return keyStart(chunkKey) + containerLowAt(container, 0)
        }

        const found = containerCeiling(container, low)

        if (found !== undefined) {
          return keyStart(chunkKey) + found
        }

        index += 1
      }

      return undefined
    },
    source: () => source,
    applyChunkUnion: (key: number, view: ChunkView) => {
      const added = unionAt(ensureKey(key), view)

      if (added !== 0) {
        size += added
        version += 1
        tuneSlots()
      }

      return added
    },
    applyChunkIntersect: (key: number, view: ChunkView) => {
      const index = findIndex(key)

      if (index === -1) {
        return 0
      }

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

          if (after === before) {
            continue
          }

          deleted += popcount32(before & ~after)
          container.words[word] = after
        }

        container.count -= deleted
      }

      if (deleted !== 0) {
        size -= deleted
        version += 1
        tuneSlots()

        if (container.count === 0) {
          removeKeyAt(index)
        } else if (container.form === 'bitmap' && container.count <= DEMOTE_MAX) {
          containers[index] = demote(container)
        }
      }

      return deleted
    },
    applyChunkDelete: (key: number, view: ChunkView) => {
      const index = findIndex(key)

      if (index === -1) {
        return 0
      }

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

          if (after === before) {
            continue
          }

          deleted += popcount32(before & ~after)
          container.words[word] = after
        }

        container.count -= deleted
      }

      if (deleted !== 0) {
        size -= deleted
        version += 1
        tuneSlots()

        if (container.count === 0) {
          removeKeyAt(index)
        } else if (container.form === 'bitmap' && container.count <= DEMOTE_MAX) {
          containers[index] = demote(container)
        }
      }

      return deleted
    },
    dropChunksNotIn: (keep: ReadonlySet<number>) => {
      let deleted = 0

      for (let index = keyCount - 1; index >= 0; index -= 1) {
        if (keep.has(keys[index])) {
          continue
        }

        deleted += containers[index].count
        removeKeyAt(index)
      }

      if (deleted !== 0) {
        size -= deleted
        version += 1
        tuneSlots()
      }

      return deleted
    },
    // Sorting first turns per-id shifts inside an array container into one merge per chunk.
    addIds: (run: Uint32Array) => foldChunks(idRunSource(run), (key, view) => kernel.applyChunkUnion(key, view)),
    deleteIds: (run: Uint32Array) => foldChunks(idRunSource(run), (key, view) => kernel.applyChunkDelete(key, view)),
  })

  return kernel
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

    if (found === low) {
      return mid
    }

    if (found < low) {
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }

  return -1
}

function arrayInsert(container: ArrayContainer, low: number): boolean {
  let lo = 0
  let hi = container.count

  while (lo < hi) {
    const mid = (lo + hi) >>> 1

    if (container.lows[mid] < low) {
      lo = mid + 1
    } else {
      hi = mid
    }
  }

  if (lo < container.count && container.lows[lo] === low) {
    return false
  }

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

  if (at === -1) {
    return false
  }

  container.lows.copyWithin(at, at + 1, container.count)
  container.count -= 1
  return true
}

function bitmapAdd(container: BitmapContainer, low: number): boolean {
  const word = low >>> 5
  const bit = 1 << (low & 31)

  if ((container.words[word] & bit) !== 0) {
    return false
  }

  container.words[word] |= bit
  container.count += 1
  return true
}

function bitmapDelete(container: BitmapContainer, low: number): boolean {
  const word = low >>> 5
  const bit = 1 << (low & 31)

  if ((container.words[word] & bit) === 0) {
    return false
  }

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

      if (container.lows[mid] <= low) {
        lo = mid + 1
      } else {
        hi = mid
      }
    }

    return lo
  }

  const word = low >>> 5

  let total = 0

  for (let index = 0; index < word; index += 1) {
    total += popcount32(container.words[index])
  }

  return total + popcount32(container.words[word] & (0xffff_ffff >>> (31 - (low & 31))))
}

function containerLowAt(container: Container, rank: number): number {
  if (container.form === 'array') {
    return container.lows[rank]
  }

  let remaining = rank

  for (let word = 0; word < CHUNK_WORDS; word += 1) {
    const bits = popcount32(container.words[word])

    if (remaining < bits) {
      return word * 32 + selectBit(container.words[word], remaining)
    }

    remaining -= bits
  }

  return -1
}

/** The largest stored low at or below `low`, or `undefined`. */
function containerFloor(container: Container, low: number): number | undefined {
  if (container.form === 'array') {
    let lo = 0
    let hi = container.count

    while (lo < hi) {
      const mid = (lo + hi) >>> 1

      if (container.lows[mid] <= low) {
        lo = mid + 1
      } else {
        hi = mid
      }
    }

    return lo === 0 ? undefined : container.lows[lo - 1]
  }

  let word = low >>> 5
  let bits = container.words[word] & (0xffff_ffff >>> (31 - (low & 31)))

  while (bits === 0) {
    word -= 1

    if (word < 0) {
      return undefined
    }

    bits = container.words[word]
  }

  return word * 32 + highestBit(bits)
}

/** The largest stored low of a non-empty container. */
function containerLast(container: Container): number {
  if (container.form === 'array') {
    return container.lows[container.count - 1]
  }

  for (let word = CHUNK_WORDS - 1; word >= 0; word -= 1) {
    const bits = container.words[word]

    if (bits !== 0) {
      return word * 32 + highestBit(bits)
    }
  }

  return -1
}

/**
 * A new array container holding the union of `container` and `view`, whose
 * combined cardinality the caller has checked fits {@link ARRAY_CONTAINER_MAX}.
 */
function mergeArray(container: ArrayContainer, view: ChunkView): ArrayContainer {
  let incoming: Uint16Array

  if (view.form === 'array') {
    incoming = view.lows
  } else {
    incoming = new Uint16Array(view.cardinality)
    let next = 0
    forEachViewLow(view, (low) => {
      incoming[next] = low
      next += 1
    })
  }

  const left = container.lows
  const leftCount = container.count
  const rightCount = view.cardinality
  const lows = new Uint16Array(Math.max(4, leftCount + rightCount))

  let a = 0
  let b = 0
  let write = 0

  while (a < leftCount && b < rightCount) {
    const leftLow = left[a]
    const rightLow = incoming[b]

    if (leftLow < rightLow) {
      lows[write] = leftLow
      a += 1
    } else if (rightLow < leftLow) {
      lows[write] = rightLow
      b += 1
    } else {
      lows[write] = leftLow
      a += 1
      b += 1
    }

    write += 1
  }

  for (; a < leftCount; a += 1, write += 1) {
    lows[write] = left[a]
  }

  for (; b < rightCount; b += 1, write += 1) {
    lows[write] = incoming[b]
  }

  return { form: 'array', lows, count: write }
}

function containerCeiling(container: Container, low: number): number | undefined {
  if (container.form === 'array') {
    let lo = 0
    let hi = container.count

    while (lo < hi) {
      const mid = (lo + hi) >>> 1

      if (container.lows[mid] < low) {
        lo = mid + 1
      } else {
        hi = mid
      }
    }

    return lo < container.count ? container.lows[lo] : undefined
  }

  let word = low >>> 5
  let bits = container.words[word] & (0xffff_ffff << (low & 31))

  while (bits === 0) {
    word += 1

    if (word >= CHUNK_WORDS) {
      return undefined
    }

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

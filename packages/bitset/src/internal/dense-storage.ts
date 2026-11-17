import { BITSET_MAX_BOUND, BITSET_MAX_ID } from '../bitset'
import {
  type ArrayChunk,
  type ChunkSource,
  type ChunkView,
  CHUNK_SIZE,
  CHUNK_WORDS,
  countWords,
  popcount32,
  selectBit,
  trailingZeros,
} from './chunks'
import type { BitsetKernel } from './kernel'
import { failCapacity, failModified } from './validation'

/** Words a dense bitset can address: one bit for every id in the domain. */
const MAX_WORDS = BITSET_MAX_BOUND / 32

/** Allocate a word run, mapping a runtime refusal to the package's capacity code. */
function allocateWords(length: number): Uint32Array<ArrayBuffer> {
  try {
    return new Uint32Array(length)
  } catch {
    return failCapacity('denseBitset', `it cannot allocate ${length} words`)
  }
}

/**
 * One flat bitmap over the ids a bitset spans.
 *
 * Storage grows by doubling and shrinks back as trailing zero words disappear,
 * so `words.length` follows the largest stored id instead of the largest id
 * ever stored. The trailing-word trim is why `source()` never reports a chunk
 * beyond what the bitset actually spans.
 *
 * @returns The `dense` container kernel.
 */
export function createDenseStorage(): BitsetKernel {
  let words = new Uint32Array(0)
  let size = 0
  let version = 0
  let mask = new Uint32Array(0)

  const grow = (needed: number): void => {
    if (needed <= words.length) return
    let length = words.length === 0 ? CHUNK_WORDS : words.length
    while (length < needed) length *= 2
    if (length > MAX_WORDS) length = MAX_WORDS

    const grown = allocateWords(length)
    grown.set(words)
    words = grown
  }

  const trim = (): void => {
    let end = words.length
    while (end > 0 && words[end - 1] === 0) end -= 1
    if (end !== words.length) words = words.subarray(0, end)
  }

  const chunkCount = (): number => Math.ceil(words.length / CHUNK_WORDS)

  const setBit = (id: number): boolean => {
    const index = id >>> 5
    if (index >= words.length) grow(index + 1)
    const bit = 1 << (id & 31)
    if ((words[index] & bit) !== 0) return false
    words[index] |= bit
    size += 1
    version += 1
    return true
  }

  const clearBit = (id: number): boolean => {
    const index = id >>> 5
    if (index >= words.length) return false
    const bit = 1 << (id & 31)
    if ((words[index] & bit) === 0) return false
    words[index] &= ~bit
    size -= 1
    version += 1
    trim()
    return true
  }

  const applyMask = (view: ArrayChunk): Uint32Array => {
    if (mask.length !== CHUNK_WORDS) mask = new Uint32Array(CHUNK_WORDS)
    else mask.fill(0)

    for (let index = 0; index < view.cardinality; index += 1) {
      const low = view.lows[index]
      mask[low >>> 5] |= 1 << (low & 31)
    }

    return mask
  }

  const ids = function* ids(): Generator<number, undefined, undefined> {
    const expected = version
    for (let index = 0; index < words.length; index += 1) {
      let bits = words[index]
      while (bits !== 0) {
        if (version !== expected) failModified()
        const bit = trailingZeros(bits)
        yield index * 32 + bit
        bits &= bits - 1
      }
    }

    return undefined
  }

  const source: ChunkSource = {
    get chunkCount(): number {
      return chunkCount()
    },
    keyAt: (index: number) => index,
    viewAt: (index: number) => {
      const start = index * CHUNK_WORDS
      const slice = words.subarray(start, Math.min(start + CHUNK_WORDS, words.length))
      return { form: 'bitmap', words: slice, cardinality: countWords(slice) }
    },
  }

  return Object.freeze({
    kind: 'dense' as const,
    version: () => version,
    size: () => size,
    has: (id: number) => {
      const index = id >>> 5
      return index < words.length && (words[index] & (1 << (id & 31))) !== 0
    },
    add: setBit,
    delete: clearBit,
    addRange: (start: number, end: number) => {
      if (start === end) return 0
      const firstWord = start >>> 5
      const lastWord = (end - 1) >>> 5
      if (lastWord >= words.length) grow(lastWord + 1)
      let added = 0

      for (let index = firstWord; index <= lastWord; index += 1) {
        const lowBit = index === firstWord ? start & 31 : 0
        const highBit = index === lastWord ? (end - 1) & 31 : 31
        const run = (0xffff_ffff >>> (31 - highBit)) & (0xffff_ffff << lowBit)
        const before = words[index]
        const after = before | run
        if (after === before) continue
        added += popcount32(after & ~before)
        words[index] = after
      }

      if (added !== 0) {
        size += added
        version += 1
      }

      return added
    },
    deleteRange: (start: number, end: number) => {
      if (start === end || words.length === 0) return 0
      const firstWord = start >>> 5
      const lastWord = (end - 1) >>> 5
      if (firstWord >= words.length) return 0
      const boundedLast = Math.min(lastWord, words.length - 1)
      let deleted = 0

      for (let index = firstWord; index <= boundedLast; index += 1) {
        const lowBit = index === firstWord ? start & 31 : 0
        const highBit = index === lastWord ? (end - 1) & 31 : 31
        const run = (0xffff_ffff >>> (31 - highBit)) & (0xffff_ffff << lowBit)
        const before = words[index]
        const after = before & ~run
        if (after === before) continue
        deleted += popcount32(before & run)
        words[index] = after
      }

      if (deleted !== 0) {
        size -= deleted
        version += 1
        trim()
      }

      return deleted
    },
    clear: () => {
      words = new Uint32Array(0)
      size = 0
      version += 1
    },
    ids,
    rank: (id: number) => {
      const index = id >>> 5
      const bounded = Math.min(index, words.length)
      let total = 0
      for (let word = 0; word < bounded; word += 1) total += popcount32(words[word])
      if (index >= words.length) return total
      return total + popcount32(words[index] & (0xffff_ffff >>> (31 - (id & 31))))
    },
    at: (index: number) => {
      let remaining = index
      for (let word = 0; word < words.length; word += 1) {
        const bits = popcount32(words[word])
        if (remaining < bits) return word * 32 + selectBit(words[word], remaining)
        remaining -= bits
      }

      return -1
    },
    ceiling: (bound: number) => {
      if (bound > BITSET_MAX_ID) return undefined
      let word = bound >>> 5
      if (word >= words.length) return undefined
      let bits = words[word] & (0xffff_ffff << (bound & 31))
      while (bits === 0) {
        word += 1
        if (word >= words.length) return undefined
        bits = words[word]
      }

      return word * 32 + trailingZeros(bits)
    },
    source: () => source,
    applyChunkUnion: (key: number, view: ChunkView) => {
      if (view.form === 'bitmap') {
        const base = key * CHUNK_WORDS
        const needed = base + view.words.length
        if (needed > words.length) grow(needed)
        let added = 0
        for (let index = 0; index < view.words.length; index += 1) {
          const before = words[base + index]
          const after = before | view.words[index]
          if (after === before) continue
          added += popcount32(after & ~before)
          words[base + index] = after
        }

        if (added !== 0) {
          size += added
          version += 1
        }

        return added
      }

      let added = 0
      const start = key * CHUNK_SIZE
      for (let index = 0; index < view.cardinality; index += 1) {
        if (setBit(start + view.lows[index])) added += 1
      }

      return added
    },
    applyChunkIntersect: (key: number, view: ChunkView) => {
      const base = key * CHUNK_WORDS
      if (base >= words.length) return 0
      const end = Math.min(words.length, base + CHUNK_WORDS)
      const bitmap = view.form === 'bitmap' ? view.words : undefined
      const keep = view.form === 'bitmap' ? undefined : applyMask(view)
      let deleted = 0

      for (let index = base; index < end; index += 1) {
        const offset = index - base
        const allowed =
          bitmap === undefined ? (keep === undefined ? 0 : keep[offset]) : offset < bitmap.length ? bitmap[offset] : 0
        const before = words[index]
        const after = before & allowed
        if (after === before) continue
        deleted += popcount32(before & ~after)
        words[index] = after
      }

      if (deleted !== 0) {
        size -= deleted
        version += 1
        trim()
      }

      return deleted
    },
    applyChunkDelete: (key: number, view: ChunkView) => {
      const base = key * CHUNK_WORDS
      if (base >= words.length) return 0
      const end = Math.min(words.length, base + CHUNK_WORDS)
      const bitmap = view.form === 'bitmap' ? view.words : undefined
      const drop = view.form === 'bitmap' ? undefined : applyMask(view)
      let deleted = 0

      for (let index = base; index < end; index += 1) {
        const offset = index - base
        const allowed =
          bitmap === undefined ? (drop === undefined ? 0 : drop[offset]) : offset < bitmap.length ? bitmap[offset] : 0
        const before = words[index]
        const after = before & ~allowed
        if (after === before) continue
        deleted += popcount32(before & ~after)
        words[index] = after
      }

      if (deleted !== 0) {
        size -= deleted
        version += 1
        trim()
      }

      return deleted
    },
    dropChunksNotIn: (keys: ReadonlySet<number>) => {
      let deleted = 0
      const total = chunkCount()
      for (let key = 0; key < total; key += 1) {
        if (keys.has(key)) continue
        const base = key * CHUNK_WORDS
        const end = Math.min(words.length, base + CHUNK_WORDS)
        for (let index = base; index < end; index += 1) {
          const before = words[index]
          if (before === 0) continue
          deleted += popcount32(before)
          words[index] = 0
        }
      }

      if (deleted !== 0) {
        size -= deleted
        version += 1
        trim()
      }

      return deleted
    },
  })
}

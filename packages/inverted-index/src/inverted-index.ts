import { CloseableIterator } from '../../__internal__/closeable-iterator'
import { InvertedIndexInvalidInputError } from './errors'

/** Immutable association from exact keys to the zero-based IDs of records that contained them. */
export interface InvertedIndex<K> {
  /** Number of distinct keys. O(1). */
  readonly size: number
  /** Number of input records, including records with no keys. O(1). */
  readonly recordCount: number
  /** A fresh iterator of matching record IDs, ascending and unique. A missing key yields an empty iterator. */
  readonly postings: (key: K) => IterableIterator<number>
  /** A fresh iterator of keys in first-seen order. */
  readonly keys: () => IterableIterator<K>
  /** A fresh iterator of keys paired with independent posting iterators, in first-seen key order. */
  readonly entries: () => IterableIterator<readonly [K, IterableIterator<number>]>
  /** The same function as `entries`. */
  readonly [Symbol.iterator]: () => IterableIterator<readonly [K, IterableIterator<number>]>
  /**
   * Visit each record matching any query key once, in ascending order. An empty query visits nothing.
   * With k query keys and u matching records, uses O(k) temporary space and O(k × (u + 1)) time.
   * Each call owns its cursors. The visitor can query the index recursively. Visitor and iterable errors propagate.
   */
  readonly forEachAny: (keys: Iterable<K>, visit: (id: number) => void) => void
}

type PackedIntegers = Uint16Array | Uint32Array

class PostingsIterator extends CloseableIterator<number> {
  #ids: PackedIntegers | undefined
  #position: number
  readonly #end: number

  constructor(ids: PackedIntegers, start: number, end: number) {
    super()
    this.#ids = ids
    this.#position = start
    this.#end = end
  }

  next(): IteratorResult<number> {
    if (this.#ids !== undefined && this.#position < this.#end) {
      return { done: false, value: this.#ids[this.#position++] }
    }

    this.close()
    return { done: true, value: undefined }
  }

  protected close(): void {
    this.#ids = undefined
  }
}

const MAX_UINT32 = 0xffff_ffff

function capacityError(detail: string): InvertedIndexInvalidInputError {
  return new InvertedIndexInvalidInputError('MAX_CAPACITY_EXCEEDED', `invertedIndex: ${detail}`)
}

interface PackedIndex<K> {
  readonly recordCount: number
  readonly ordinals: Map<K, number> | undefined
  readonly offsets: PackedIntegers
  readonly ids: PackedIntegers
}

function packedIntegers(length: number, maximum: number): PackedIntegers {
  try {
    return maximum <= 0xffff ? new Uint16Array(length) : new Uint32Array(length)
  } catch (error) {
    if (error instanceof RangeError) {
      throw capacityError(error.message)
    }

    throw error
  }
}

function isOrdinal(key: unknown, limit: number): key is number {
  return typeof key === 'number' && Number.isInteger(key) && key >= 0 && key < limit
}

function pack<R, K>(records: Iterable<R>, keysOf: (record: R, id: number) => Iterable<K>): PackedIndex<K> {
  let ordinals: Map<K, number> | undefined
  const counts: number[] = []
  const lastRecord: number[] = []
  const postingKeys: number[] = []
  const postingRecords: number[] = []

  let recordCount = 0

  function intern(key: K): number {
    const next = counts.length

    if (ordinals === undefined && isOrdinal(key, next + 1)) {
      return key
    }

    try {
      if (ordinals === undefined) {
        ordinals = new Map()

        for (let ordinal = 0; ordinal < next; ordinal += 1) {
          ordinals.set(ordinal as K, ordinal)
        }
      }

      const known = ordinals.get(key)

      if (known !== undefined) {
        return known
      }

      ordinals.set(key, next)
      return next
    } catch (error) {
      if (error instanceof RangeError) {
        throw capacityError(error.message)
      }

      throw error
    }
  }

  for (const record of records) {
    const id = recordCount

    if (id > MAX_UINT32) {
      throw capacityError('record IDs must fit in an unsigned 32-bit integer')
    }

    recordCount += 1

    for (const key of keysOf(record, id)) {
      const ordinal = intern(key)

      if (lastRecord[ordinal] === id) {
        continue
      }

      if (postingKeys.length === MAX_UINT32) {
        throw capacityError('the posting count exceeds the 32-bit offset limit')
      }

      lastRecord[ordinal] = id
      counts[ordinal] = (counts[ordinal] ?? 0) + 1
      postingKeys.push(ordinal)
      postingRecords.push(id)
    }
  }

  const offsets = packedIntegers(counts.length + 1, postingKeys.length)
  const ids = packedIntegers(postingKeys.length, recordCount - 1)

  let end = 0

  for (let ordinal = 0; ordinal < counts.length; ordinal += 1) {
    end += counts[ordinal]
    offsets[ordinal] = end
  }

  offsets[counts.length] = end

  for (let i = postingKeys.length - 1; i >= 0; i -= 1) {
    const ordinal = postingKeys[i]

    offsets[ordinal] -= 1
    ids[offsets[ordinal]] = postingRecords[i]
  }

  return { recordCount, ordinals, offsets, ids }
}

/**
 * Index `records` by the exact keys returned by `keysOf(record, id)`. The selector is called once per record.
 * Each iterable is consumed once. Keys use Map equality. Repeated keys on one record yield one posting.
 * IDs denote positions in the input at build time. The index retains keys and IDs after construction.
 *
 * Expected O(n + t) construction time for n records and t yielded keys, excluding the selector's own work.
 * With p distinct record/key associations and k distinct keys, both build workspace and retained storage are O(p + k).
 * A single-key lookup costs expected O(1) plus O(1) per returned ID.
 *
 * @throws {InvertedIndexInvalidInputError} With code `MAX_CAPACITY_EXCEEDED` when a record ID or the posting
 * count exceeds 2³² − 1, or when the runtime rejects the key table or packed columns. Errors raised by input
 * iterators and the selector propagate to the caller.
 */
export function invertedIndex<R, K>(
  records: Iterable<R>,
  keysOf: (record: R, id: number) => Iterable<K>,
): InvertedIndex<K> {
  const { recordCount, ordinals, offsets, ids } = pack(records, keysOf)
  const size = offsets.length - 1

  function ordinalOf(key: K): number | undefined {
    if (ordinals !== undefined) {
      return ordinals.get(key)
    }

    return isOrdinal(key, size) ? key : undefined
  }

  function* keys(): IterableIterator<K> {
    if (ordinals !== undefined) {
      yield* ordinals.keys()
    } else {
      for (let ordinal = 0; ordinal < size; ordinal += 1) {
        yield ordinal as K
      }
    }
  }

  function row(ordinal: number | undefined): IterableIterator<number> {
    return ordinal === undefined
      ? new PostingsIterator(ids, 0, 0)
      : new PostingsIterator(ids, offsets[ordinal], offsets[ordinal + 1])
  }

  function* entries(): IterableIterator<readonly [K, IterableIterator<number>]> {
    let ordinal = 0

    for (const key of keys()) {
      yield [key, row(ordinal)]
      ordinal += 1
    }
  }

  function forEachAny(queryKeys: Iterable<K>, visit: (id: number) => void): void {
    const ranges: number[] = []

    for (const key of queryKeys) {
      const ordinal = ordinalOf(key)

      if (ordinal !== undefined) {
        ranges.push(offsets[ordinal], offsets[ordinal + 1])
      }
    }

    let previous = -1

    for (;;) {
      let next = recordCount

      for (let i = 0; i < ranges.length; i += 2) {
        let position = ranges[i]
        const end = ranges[i + 1]

        if (position === end) {
          continue
        }

        if (ids[position] === previous) {
          position += 1
          ranges[i] = position
        }

        if (position < end && ids[position] < next) {
          next = ids[position]
        }
      }

      if (next === recordCount) {
        return
      }

      visit(next)
      previous = next
    }
  }

  return Object.freeze({
    size,
    recordCount,
    postings: (key: K) => row(ordinalOf(key)),
    keys,
    entries,
    [Symbol.iterator]: entries,
    forEachAny,
  })
}

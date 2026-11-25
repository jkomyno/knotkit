/**
 * The block layouts this package constructs. `restart-point` is the only one: prefix-compressed entries with a full
 * key every `restartInterval` entries, the layout LevelDB, RocksDB, and SlateDB use for SSTable data and index blocks.
 */
export const SORTED_BLOCK_KINDS: readonly ['restart-point'] = Object.freeze(['restart-point'] as const)

/** A layout of {@link SortedBlock}, the serializable discriminant its `kind` reports. */
export type SortedBlockKind = (typeof SORTED_BLOCK_KINDS)[number]

/** One key-value pair of a block. Keys are compared by `compareBytes` from `knotkit/key-encoding`. */
export type SortedBlockEntry = readonly [key: Uint8Array, value: Uint8Array]

/** Options for {@link SortedBlockFactory} when it builds a `restart-point` block. */
export interface RestartPointSortedBlockOptions {
  /**
   * Entries between two restart points, a positive safe integer; `16` when omitted. A restart point stores its key
   * whole, so a smaller interval spends more bytes on keys and on the restart table and scans fewer entries per read.
   */
  readonly restartInterval?: number
}

/**
 * An immutable sorted key-value block held in one `Uint8Array`.
 *
 * Keys are distinct and ascend under `compareBytes`. Every read returns fresh copies of the bytes it reports, so a
 * caller can mutate what it receives without changing the block, and the block owns a copy of every byte it was built
 * from. A block never changes after construction, so its iterators never observe a modification.
 */
export interface SortedBlock {
  readonly kind: SortedBlockKind
  /** Number of entries. */
  readonly size: number
  /** Bytes of the encoded block payload: entries, restart table, and trailer. */
  readonly byteLength: number
  /** A copy of the smallest key, or `undefined` for an empty block. */
  readonly firstKey: Uint8Array | undefined
  /** A copy of the largest key, or `undefined` for an empty block. */
  readonly lastKey: Uint8Array | undefined
  /**
   * A copy of the value stored under `key`, or `undefined` when the block holds no such key.
   *
   * @throws {SortedBlockInvalidInputError} With `INVALID_KEY` when `key` is not a `Uint8Array`.
   */
  readonly get: (key: Uint8Array) => Uint8Array | undefined
  /**
   * Whether the block holds `key`.
   *
   * @throws {SortedBlockInvalidInputError} With `INVALID_KEY` when `key` is not a `Uint8Array`.
   */
  readonly has: (key: Uint8Array) => boolean
  /**
   * A copy of the smallest entry whose key is at or above `key` under `compareBytes`, or `undefined` when every key
   * sorts below it.
   *
   * @throws {SortedBlockInvalidInputError} With `INVALID_KEY` when `key` is not a `Uint8Array`.
   */
  readonly ceiling: (key: Uint8Array) => SortedBlockEntry | undefined
  /**
   * Walk entries in ascending key order: every entry, the open range `[start, +∞)`, or the half-open range
   * `[start, end)`. Bounds are checked when the call is made, not on the first step.
   *
   * @throws {SortedBlockInvalidInputError} With `INVALID_KEY` when a bound is not a `Uint8Array`, or `INVALID_RANGE`
   * when `end` sorts before `start`.
   */
  readonly entries: (
    ...bounds: [] | [start: Uint8Array] | [start: Uint8Array, end: Uint8Array]
  ) => IterableIterator<SortedBlockEntry>
  /** The same function as `entries`: a full walk in ascending key order. */
  readonly [Symbol.iterator]: () => IterableIterator<SortedBlockEntry>
}

/** A factory that builds a {@link SortedBlock} from entries already in strictly ascending key order. */
export type SortedBlockFactory = (
  entries: Iterable<SortedBlockEntry>,
  options?: RestartPointSortedBlockOptions,
) => SortedBlock

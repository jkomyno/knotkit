export const FREQUENCY_TABLE_KINDS: readonly ['fenwick', 'flat'] = Object.freeze(['fenwick', 'flat'])
export type FrequencyTableKind = (typeof FREQUENCY_TABLE_KINDS)[number]

/** Exact nonnegative frequencies over integer keys in [0, capacity). */
export interface FrequencyTable {
  readonly kind: FrequencyTableKind
  /** Number of addressable keys, fixed at construction. */
  readonly capacity: number
  /** Sum of all frequencies, including repeated occurrences. O(1). */
  readonly size: number
  /** Add delta occurrences of key, defaulting to one. Negative deltas remove occurrences.
   * @throws {FrequencyTableInvalidInputError} INVALID_INDEX for an invalid key, INVALID_DELTA for a delta that is
   * not a safe integer, COUNT_UNDERFLOW for a negative resulting frequency, or COUNT_OVERFLOW for a total above 2^32 - 1.
   * A rejected update leaves all counts unchanged.
   */
  readonly add: (key: number, delta?: number) => void
  /** Read the exact frequency of key. An unobserved key has count zero.
   * @throws {FrequencyTableInvalidInputError} INVALID_INDEX for a key outside the integer domain.
   */
  readonly count: (key: number) => number
  /** Sum frequencies of keys in [0, end).
   * @throws {FrequencyTableInvalidInputError} INVALID_RANGE for a noninteger endpoint or one outside [0, capacity].
   */
  readonly prefixSum: (end: number) => number
  /** Sum frequencies of keys in [start, end).
   * @throws {FrequencyTableInvalidInputError} INVALID_RANGE for noninteger, reversed, or out-of-domain bounds.
   */
  readonly rangeSum: (start: number, end: number) => number
  /** Read the key at a zero-based position, counting duplicates. Negative positions count from the end.
   * @throws {FrequencyTableInvalidInputError} INVALID_INDEX for a noninteger position or one outside [-size, size).
   */
  readonly at: (position: number) => number
  /** Reset all counts, retaining the allocated storage. O(capacity). */
  readonly clear: () => void
}

export type FrequencyTableFactory = (capacity: number) => FrequencyTable

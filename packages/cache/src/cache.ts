/**
 * Read the current time, in milliseconds on the caller's own scale.
 *
 * Only differences between readings matter, so a monotonic clock
 * (`performance.now`) and a wall clock (`Date.now`) both work. A clock that
 * moves backwards only delays expiry. The cache never reads time on its own:
 * injecting the clock keeps every expiry decision replayable in a test.
 */
export type Clock = () => number

/** One key and the value stored under it. */
export interface CacheEntry<out K, out V> {
  /** The key the value is stored under. */
  readonly key: K
  /** The value stored under {@link key}. */
  readonly value: V
}

/**
 * The options every cache factory accepts, whatever its eviction policy.
 *
 * The record is the same for every policy, so a caller can switch policy by
 * changing the factory alone.
 */
export interface CacheOptions<in K, in V> {
  /**
   * The bound the cache keeps itself within. Without {@link weigh}, it counts
   * entries and must be a positive safe integer. With {@link weigh}, it bounds
   * the total weight and may be any positive finite number.
   */
  readonly capacity: number
  /**
   * Give one entry's share of {@link capacity}. Called once per `set`, before
   * the cache changes. The result must be a positive finite number no larger
   * than `capacity`. Omit it to weigh every entry as 1.
   */
  readonly weigh?: (key: K, value: V) => number
  /**
   * How long after its `set` an entry stays readable, in the milliseconds of
   * {@link clock}. An entry whose age has reached `timeToLive` is never
   * returned again. Requires `clock`.
   */
  readonly timeToLive?: number
  /** The time source that {@link timeToLive} is measured against. */
  readonly clock?: Clock
}

/**
 * A bounded in-memory key-value store that evicts entries under its policy to
 * stay within capacity.
 *
 * Keys are compared with `SameValueZero`, the same equality that `Map` uses.
 * `undefined` is not a storable value, so `get` returning `undefined` always
 * means the key is absent or expired.
 *
 * Expiry is lazy: nothing runs on a timer. An expired entry is dropped when
 * something touches it, when the policy needs its room, or when
 * `deleteExpired` runs; until then it still counts toward {@link size} and
 * {@link totalWeight}.
 *
 * Both type parameters are invariant: a mutable cache both consumes and
 * produces `K` and `V`. Every callable member is declared in property syntax
 * so `strictFunctionTypes` keeps the parameters contravariant; method-syntax
 * parameters would compare bivariantly and let `Cache<string, Dog>` widen
 * into `Cache<string, Animal>`, defeating the invariance `in out` exists to
 * enforce.
 */
export interface Cache<in out K, in out V> {
  /** The eviction policy this cache follows. */
  readonly kind: CacheKind
  /** Number of entries held, including expired entries nothing has touched yet. O(1). */
  readonly size: number
  /**
   * Summed weight of the entries held, including expired entries nothing has
   * touched yet. Equals {@link size} when the cache was built without
   * `weigh`. O(1).
   */
  readonly totalWeight: number
  /**
   * Return the value stored under the key, counting the read as a use for the
   * eviction policy, or `undefined` when the key is absent or expired.
   *
   * @throws {CacheInvalidInputError} With code `INVALID_CLOCK_READING` when
   * the injected clock returns a non-finite number.
   */
  readonly get: (key: K) => V | undefined
  /**
   * Return the value stored under the key without counting the read as a use,
   * or `undefined` when the key is absent or expired.
   *
   * @throws {CacheInvalidInputError} With code `INVALID_CLOCK_READING` when
   * the injected clock returns a non-finite number.
   */
  readonly peek: (key: K) => V | undefined
  /**
   * Return `true` when the key holds an unexpired value. Never counts as a
   * use.
   *
   * @throws {CacheInvalidInputError} With code `INVALID_CLOCK_READING` when
   * the injected clock returns a non-finite number.
   */
  readonly has: (key: K) => boolean
  /**
   * Store the value under the key, replacing any value already there, after
   * evicting what the policy chooses until the entry fits. The key just set
   * is never evicted by its own call.
   *
   * @returns The entries evicted to make room, in eviction order. Expired
   * entries removed along the way are not reported. Empty when nothing was
   * evicted.
   * @throws {CacheInvalidInputError} With code `INVALID_VALUE` when the value
   * is `undefined`, `INVALID_WEIGHT` when `weigh` returns anything but a
   * positive finite number, `ENTRY_TOO_HEAVY` when the entry alone outweighs
   * capacity, or `INVALID_CLOCK_READING` when the injected clock returns a
   * non-finite number. The cache is unchanged after any of these.
   */
  readonly set: (key: K, value: V) => readonly CacheEntry<K, V>[]
  /**
   * Remove the key.
   *
   * @returns `true` when an unexpired entry was removed; `false` when the key
   * was absent or had expired.
   * @throws {CacheInvalidInputError} With code `INVALID_CLOCK_READING` when
   * the injected clock returns a non-finite number.
   */
  readonly delete: (key: K) => boolean
  /** Remove every entry, including any bookkeeping the policy keeps for keys it has evicted. */
  readonly clear: () => void
  /**
   * Remove every expired entry now.
   *
   * @returns How many entries were removed. Always 0 without `timeToLive`.
   * @throws {CacheInvalidInputError} With code `INVALID_CLOCK_READING` when
   * the injected clock returns a non-finite number.
   */
  readonly deleteExpired: () => number
  /**
   * Iterate over the key of every unexpired entry, once each, in an order the
   * policy defines and this contract does not promise. Keys added after this
   * call returns are not visited, even before the first step; a key replaced
   * during the walk yields its current value, as a `Map` iterator does.
   *
   * @throws {CacheInvalidInputError} With code `INVALID_CLOCK_READING` from a
   * step of the walk when the injected clock returns a non-finite number.
   */
  readonly keys: () => IterableIterator<K>
  /**
   * Iterate over every unexpired value, in the order {@link keys} uses.
   *
   * @throws {CacheInvalidInputError} With code `INVALID_CLOCK_READING`, as {@link keys} does.
   */
  readonly values: () => IterableIterator<V>
  /**
   * Iterate over every unexpired entry, in the order {@link keys} uses.
   *
   * @throws {CacheInvalidInputError} With code `INVALID_CLOCK_READING`, as {@link keys} does.
   */
  readonly entries: () => IterableIterator<CacheEntry<K, V>>
}

/**
 * Every eviction policy this package provides, as a runtime value.
 *
 * Exported so a caller can enumerate the policies exhaustively without
 * restating them, and so {@link CacheKind} is derived from the list rather
 * than duplicating it.
 */
export const CACHE_KINDS = ['least-recently-used', 'sieve', 's3-fifo'] as const

/** Eviction policies provided by this package. */
export type CacheKind = (typeof CACHE_KINDS)[number]

/** Factory signature shared by every eviction policy. */
export interface CacheFactory {
  <K, V>(options: CacheOptions<K, V>): Cache<K, V>
}

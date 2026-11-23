/**
 * Read the current time, in milliseconds on the caller's own scale.
 *
 * Only differences between readings matter, so a monotonic clock
 * (`performance.now`) and a wall clock (`Date.now`) both work. The cache never
 * reads time on its own: injecting the clock keeps every expiry decision
 * replayable in a test.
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
 * One thing a cache did, reported to {@link CacheOptions.trace} in the order it
 * happened.
 *
 * - `hit` and `miss`: a `get` found the key, or did not (an expired key
 *   reports `expire` first, then `miss`). `peek` and `has` report neither.
 * - `insert` and `update`: a `set` stored a key the cache did not hold, or
 *   replaced one it did. It follows the `evict` and `expire` events the same
 *   `set` caused.
 * - `evict`: the policy chose the key to make room; it is one of the entries
 *   `set` returns.
 * - `delete`: `delete` removed an unexpired key.
 * - `expire`: an entry was dropped because it had expired, by any member that
 *   found it, including `deleteExpired` and an eviction that reached it.
 *
 * `clear` reports nothing.
 */
export interface CacheTraceEvent<out K> {
  /** What the cache did. */
  readonly kind: 'hit' | 'miss' | 'insert' | 'update' | 'evict' | 'delete' | 'expire'
  /** The key it did it to. */
  readonly key: K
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
   * the exact sum of the supplied binary floating-point weights and may be
   * any positive finite number. There is no rounding tolerance at the bound.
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
  /**
   * The time source that {@link timeToLive} is measured against. A clock that
   * moves backwards only delays expiry.
   */
  readonly clock?: Clock
  /**
   * Receive a {@link CacheTraceEvent} for each hit, miss, insert, update,
   * eviction, delete, and expiry, in order, so a caller can replay or scrub
   * the policy's behavior. Any array fits. Omitted, the cache allocates no
   * event objects. Events are immutable; the sink is not read by the cache.
   */
  readonly trace?: { readonly push: (event: CacheTraceEvent<K>) => unknown }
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
 *
 * A cache built by `customCache` adds two rules, because its policy is
 * caller code: every member except `kind`, `size`, and `totalWeight` throws
 * `CacheInvalidInputError` with code `REENTRANT_POLICY` when called from
 * inside one of that cache's own policy callbacks, and an error a policy
 * callback throws propagates out of the member that called it.
 */
export interface Cache<in out K, in out V> {
  /** The eviction policy this cache follows: a built-in one, or `'custom'` for a caller-supplied one. */
  readonly kind: CacheKind | CustomCacheKind
  /** Number of entries held, including expired entries nothing has touched yet. O(1). */
  readonly size: number
  /**
   * Summed weight of the entries held, including expired entries nothing has
   * touched yet, rounded to the nearest representable number. Capacity is
   * enforced against the exact sum before rounding. Equals {@link size} when
   * the cache was built without `weigh`. O(1).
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
   * non-finite number. The cache is unchanged after any of these. A
   * `customCache` also throws `INVALID_VICTIM` when its policy's
   * `chooseVictim` names a key the cache does not hold or the key being set.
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
export const CACHE_KINDS: readonly ['least-recently-used', 'sieve', 's3-fifo'] = Object.freeze([
  'least-recently-used',
  'sieve',
  's3-fifo',
])

/**
 * Eviction policies provided by this package, the ones `__CACHE_LAYOUTS`
 * builds. A cache built from a caller-supplied policy reports a
 * {@link CustomCacheKind} instead.
 */
export type CacheKind = (typeof CACHE_KINDS)[number]

/** Factory signature shared by every eviction policy. */
export interface CacheFactory {
  <K, V>(options: CacheOptions<K, V>): Cache<K, V>
}

/**
 * Every `kind` a cache built from a caller-supplied eviction policy reports.
 *
 * Kept apart from {@link CACHE_KINDS} because its factory takes a `policy`
 * the built-in factories do not, so a sweep over `__CACHE_LAYOUTS` can build
 * every entry from one options record.
 */
export const CUSTOM_CACHE_KINDS: readonly ['custom'] = Object.freeze(['custom'])

/** The `kind` of a cache whose eviction policy the caller supplies. */
export type CustomCacheKind = (typeof CUSTOM_CACHE_KINDS)[number]

/** What {@link CacheEvictionPolicy.chooseVictim} may consult while it chooses. */
export interface CacheVictimContext<in out K> {
  /**
   * The key being set when the cache already holds it, which must not be
   * chosen; `undefined` when the key being set is new. A key that is itself
   * `undefined` is indistinguishable here, so a policy over such keys must
   * not rely on this field to tell the two apart.
   */
  readonly protectedKey: K | undefined
  /**
   * Return `true` when the cache holds the key and its entry has expired by
   * the clock reading of the `set` that asked; `false` otherwise, and always
   * without `timeToLive`. An expired victim is dropped without being
   * reported, so returning one first spares a live entry.
   */
  readonly isExpired: (key: K) => boolean
}

/**
 * A caller-supplied eviction policy: the order in which a `customCache`
 * gives up its keys.
 *
 * The cache owns every entry, weight, expiry, and validation; the policy sees
 * keys only and owns only the order it will evict them in. The cache tells it
 * when a key becomes resident, is used, or leaves, and asks it for a victim
 * when a `set` needs room. `peek` and `has` never report a use; like every
 * read, they report `deleted` when they drop an entry they find expired.
 *
 * Every callback runs synchronously inside a cache member, and none may call
 * back into that cache: such a call throws `CacheInvalidInputError` with
 * code `REENTRANT_POLICY`. Reading `size` and `totalWeight` is allowed.
 * An error a callback throws propagates out of the cache member that called
 * it; `customCache` documents what each one leaves behind.
 */
export interface CacheEvictionPolicy<in out K> {
  /** A key the cache did not hold became resident, through `set`. */
  readonly added: (key: K) => void
  /** A resident key was read with `get`, or replaced with `set`: a replacement counts as a use. */
  readonly used: (key: K) => void
  /**
   * A resident key left the cache: deleted, dropped after it expired, or
   * evicted. Not called for `clear`.
   */
  readonly deleted: (key: K) => void
  /**
   * Return the resident key to evict next. Called only while the cache holds
   * at least one key other than {@link CacheVictimContext.protectedKey}, and
   * before anything is removed for it. Returning a key the cache does not
   * hold, or the protected key, throws `INVALID_VICTIM` from `set` and leaves
   * that eviction undone. `deleted` follows for the returned key.
   */
  readonly chooseVictim: (context: CacheVictimContext<K>) => K
  /**
   * Forget every key, because the cache was cleared. A policy that keeps any
   * per-key state must provide it: `clear` reports no `deleted` per key.
   */
  readonly clear?: () => void
}

/**
 * Build one cache's {@link CacheEvictionPolicy}. Called once per cache, at
 * construction and after the options are validated, with the validated
 * `capacity`: in entries without `weigh`, in weight with it.
 */
export type CacheEvictionPolicyFactory<K> = (capacity: number) => CacheEvictionPolicy<K>

/** {@link CacheOptions}, plus the eviction policy a `customCache` follows. */
export interface CustomCacheOptions<in out K, in V> extends CacheOptions<K, V> {
  /** Build the cache's eviction policy. */
  readonly policy: CacheEvictionPolicyFactory<K>
}

/** Factory signature of every cache built from a caller-supplied eviction policy. */
export interface CustomCacheFactory {
  <K, V>(options: CustomCacheOptions<K, V>): Cache<K, V>
}

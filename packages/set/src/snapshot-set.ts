/*
 * Storage layout, drawn for `add('a')`, `add('b')`, `snapshot()`, `remove('a')`,
 * `snapshot()`, `add('a')`, `add('c')`, `snapshot()`:
 *
 *   version:  1     2     3     4     5     6     7     8
 *   event:    +a    +b    S     -a    S     +a    +c    S
 *                         |           |                 |
 *                         s1 = 3      s2 = 5            s3 = 8
 *
 *   Toggle versions, one entry per effective mutation:
 *
 *     a -> [1, 4, 6]
 *     b -> [2]
 *     c -> [7]
 *
 * `snapshot()` shares the same version counter as `add`/`remove`, so it costs
 * one increment and mints an id without copying anything. Presence of a value
 * at version `t` is (count of its toggle entries <= t) % 2 === 1:
 *
 *   hasAt(3, 'a')  entries <= 3 -> [1]        1 entry,  odd   -> true
 *   hasAt(5, 'a')  entries <= 5 -> [1, 4]     2 entries, even -> false
 *   hasAt(8, 'a')  entries <= 8 -> [1, 4, 6]  3 entries, odd  -> true
 *   hasAt(3, 'c')  entries <= 3 -> []         0 entries, even -> false
 *
 * A no-op `add` (value already present) or a no-op `remove` (value already
 * absent) appends nothing, so effective mutations on a single value strictly
 * alternate insert, delete, insert. `has` is therefore a parity check on
 * history length, not a search; `hasAt` binary-searches the history for the
 * count of entries at or below the snapshot id instead of just reading its
 * length.
 */

import { type ValueRegistry, createValueRegistry } from './internal/value-registry'

/**
 * A mutable set backed by per-value toggle-version history.
 *
 * Values are compared with `SameValueZero`, the same equality that `Map` and
 * `Set` use. `NaN` equals itself, and `0` equals `-0`.
 *
 * `values()` walks values in first-registration order — the order a value was
 * first added, not `Set`'s reinsertion order. A value that is removed and
 * later re-added keeps its original position, because its registry index
 * never changes.
 *
 * `snapshot()` mints an id denoting the set's state at the moment of the
 * call. Later mutations never change any answer derived from an id minted at
 * or before that call — that is the one invariant the whole design exists to
 * hold. Only ids `snapshot()` returned are valid; `hasAt` and `valuesAt`
 * throw for anything else, including a version number the structure passed
 * through but never handed out as a snapshot id.
 *
 * All implementations mutate in place.
 */
export interface SnapshotSet<T> {
  /** Stable identifier for the implementation's storage layout. */
  readonly kind: SnapshotSetKind
  /** Number of values currently present. O(1). */
  readonly size: number
  /** Return `true` when the value is currently present. O(1) average. */
  has(value: T): boolean
  /**
   * Insert a value. O(1) amortized.
   *
   * A no-op when the value is already present.
   *
   * @returns `true` when the value was not already present.
   */
  add(value: T): boolean
  /**
   * Delete a value. O(1) average.
   *
   * A no-op when the value is not present.
   *
   * @returns `true` when the value was present and is now removed.
   */
  remove(value: T): boolean
  /**
   * Iterate over the values present when the call was made, in
   * first-registration order. O(1) per step, O(n) total.
   *
   * The iterator covers the values present at call time; mutating the set
   * while iterating does not extend the walk.
   */
  values(): IterableIterator<T>
  /**
   * Mint an id denoting the set's state at this moment. O(1); nothing is
   * copied.
   *
   * Shares its counter with `add`/`remove`, so two `snapshot()` calls with no
   * intervening mutation return different ids that answer identically for
   * every value. Ids are strictly increasing across the structure's
   * lifetime.
   */
  snapshot(): number
  /**
   * Return `true` when the value was present at the given snapshot.
   * O(log h), where h is the number of times that value has toggled.
   *
   * @throws {Error} When `id` was never returned by `snapshot()`.
   */
  hasAt(id: number, value: T): boolean
  /**
   * Iterate over the values present at the given snapshot, in
   * first-registration order. O(r * log h) total, where r is the number of
   * values registered at or before the snapshot and h is a given value's
   * toggle count.
   *
   * This cost is proportional to how many values had been *registered* by
   * that snapshot, not to how many the snapshot's result actually contains —
   * an old snapshot on a set that has since churned through many distinct
   * values still pays for every value registered before it, including ones
   * long removed by then.
   *
   * The iterator covers the registry prefix that existed when the call was
   * made; mutating the set while iterating does not change the walk.
   *
   * @throws {Error} When `id` was never returned by `snapshot()`.
   */
  valuesAt(id: number): IterableIterator<T>
}

/** Storage layouts provided by this package. Only `'version-chain'` ships today; see KTD-5 in the plan. */
export type SnapshotSetKind = 'version-chain'

/** Create a {@link SnapshotSet} from an optional iterable of values. */
export type SnapshotSetFactory = <T>(values?: Iterable<T>) => SnapshotSet<T>

/**
 * Yield the values present among the first `bound` registry indices. Taking
 * `bound` as an argument freezes it when the generator is created rather than
 * when it is first advanced, so values registered afterward are excluded even
 * though presence itself is still read live at each step.
 */
function* presentValues<T>(
  registry: ValueRegistry<T>,
  history: readonly number[][],
  bound: number,
): IterableIterator<T> {
  for (let index = 0; index < bound; index += 1) {
    if (history[index].length % 2 === 1) {
      yield registry.valueAt(index)
    }
  }
}

/**
 * Count the entries of a strictly increasing array that are at or below
 * `id`, by binary-searching for `id`'s upper bound (insertion point). O(log
 * entries.length).
 */
function countAtOrBelow(entries: readonly number[], id: number): number {
  let low = 0
  let high = entries.length

  while (low < high) {
    const mid = (low + high) >>> 1

    if (entries[mid] <= id) {
      low = mid + 1
    } else {
      high = mid
    }
  }

  return low
}

/**
 * Yield the values present at `id` among the first `bound` registry indices,
 * in registry order. Mirrors {@link presentValues}, but reads parity as of a
 * past snapshot rather than the live history length. Taking `bound` as an
 * argument freezes the registry prefix walked at generator-creation time.
 */
function* historicalValues<T>(
  registry: ValueRegistry<T>,
  history: readonly number[][],
  bound: number,
  id: number,
): IterableIterator<T> {
  for (let index = 0; index < bound; index += 1) {
    if (countAtOrBelow(history[index], id) % 2 === 1) {
      yield registry.valueAt(index)
    }
  }
}

/**
 * Create a {@link SnapshotSet} backed by one toggle-version history per value,
 * optionally pre-populated from an iterable.
 *
 * Diverges from `@knotkit/disjoint-set`'s `disjointSet`: a duplicate value in
 * the initial iterable is a silent no-op, matching `add`'s no-op-on-present
 * rule (R4), rather than a throw.
 *
 * @param values - Values to insert, in iteration order.
 */
export function snapshotSet<T>(values?: Iterable<T>): SnapshotSet<T> {
  const registry = createValueRegistry<T>()
  // One toggle-version list per registered value, indexed the same way as the registry.
  const history: number[][] = []
  // Ids `snapshot()` has returned. Membership in this set is the whole validity
  // check (KTD-3): it rejects a non-integer, a negative number, an id above
  // the current version, and a real version number some mutation passed
  // through but that no `snapshot()` call ever returned, all in one lookup.
  const mintedIds = new Set<number>()
  let version = 0
  let size = 0

  function add(value: T): boolean {
    let index = registry.indexOf(value)

    if (index === undefined) {
      index = registry.register(value)
      history.push([])
    }

    const entries = history[index]

    // Even length (0, 2, ...) means absent, so this add is effective.
    if (entries.length % 2 === 0) {
      version += 1
      entries.push(version)
      size += 1

      return true
    }

    // Odd length means already present: a no-op.
    return false
  }

  function remove(value: T): boolean {
    const index = registry.indexOf(value)

    if (index === undefined) {
      return false
    }

    const entries = history[index]

    // Odd length means present, so this remove is effective.
    if (entries.length % 2 === 1) {
      version += 1
      entries.push(version)
      size -= 1

      return true
    }

    // Even length means already absent, or never registered: a no-op.
    return false
  }

  function has(value: T): boolean {
    const index = registry.indexOf(value)

    if (index === undefined) {
      return false
    }

    return history[index].length % 2 === 1
  }

  function assertMinted(id: number): void {
    if (!mintedIds.has(id)) {
      throw new Error(`Snapshot id ${id} was never returned by snapshot()`)
    }
  }

  function snapshot(): number {
    version += 1
    mintedIds.add(version)

    return version
  }

  function hasAt(id: number, value: T): boolean {
    assertMinted(id)

    const index = registry.indexOf(value)

    if (index === undefined) {
      return false
    }

    return countAtOrBelow(history[index], id) % 2 === 1
  }

  /**
   * Count registry indices whose first toggle version is at or below `id`.
   * Sound because first-registration order (KTD-4) makes a value's first
   * toggle version strictly increasing by registry index, so this is the
   * cutoff beyond which no value can possibly be present at `id`.
   */
  function registeredCountAtOrBefore(id: number): number {
    let low = 0
    let high = registry.size

    while (low < high) {
      const mid = (low + high) >>> 1

      if (history[mid][0] <= id) {
        low = mid + 1
      } else {
        high = mid
      }
    }

    return low
  }

  function valuesAt(id: number): IterableIterator<T> {
    assertMinted(id)

    return historicalValues(registry, history, registeredCountAtOrBefore(id), id)
  }

  if (values !== undefined) {
    for (const value of values) {
      add(value)
    }
  }

  return {
    kind: 'version-chain',

    get size(): number {
      return size
    },

    has,
    add,
    remove,

    values(): IterableIterator<T> {
      return presentValues(registry, history, registry.size)
    },

    snapshot,
    hasAt,
    valuesAt,
  }
}

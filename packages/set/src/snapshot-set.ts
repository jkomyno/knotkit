/*
 * Storage layout, drawn for the sequence `add('a')`, `add('b')`, `remove('a')`,
 * `add('a')`, `add('c')` (snapshot markers omitted until U3 adds `snapshot()`):
 *
 *   version:  1     2     4     6     7
 *   event:    +a    +b    -a    +a    +c
 *
 *   Toggle versions, one entry per effective mutation:
 *
 *     a -> [1, 4, 6]
 *     b -> [2]
 *     c -> [7]
 *
 *   Presence of a value is (length of its toggle-version list) % 2 === 1:
 *
 *     a -> 3 entries, odd  -> present
 *     b -> 1 entry,  odd  -> present
 *     c -> 1 entry,  odd  -> present
 *
 * A no-op `add` (value already present) or a no-op `remove` (value already
 * absent) appends nothing, so effective mutations on a single value strictly
 * alternate insert, delete, insert. `has` is therefore a parity check on
 * history length, not a search. U3 adds `snapshot()`, which shares this same
 * version counter, and `hasAt`/`valuesAt`, which binary-search a value's
 * history for the count of entries at or below a snapshot id.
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
 * This interface covers current-state membership only. U3 extends it with
 * `snapshot()`, `hasAt(id, value)`, and `valuesAt(id)`, which read membership
 * as of a past snapshot without disturbing it.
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
  }
}

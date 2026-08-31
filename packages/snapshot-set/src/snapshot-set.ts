/*
 * Storage layout, drawn for `add('a')`, `add('b')`, `createSnapshot()`, `delete('a')`,
 * `createSnapshot()`, `add('a')`, `add('c')`, `createSnapshot()`:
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
 * `createSnapshot()` shares the same version counter as `add`/`delete`, so it costs
 * one increment and mints an id without copying anything. Presence of a value
 * at version `t` is (count of its toggle entries <= t) % 2 === 1:
 *
 *   hasAt(3, 'a')  entries <= 3 -> [1]        1 entry,  odd   -> true
 *   hasAt(5, 'a')  entries <= 5 -> [1, 4]     2 entries, even -> false
 *   hasAt(8, 'a')  entries <= 8 -> [1, 4, 6]  3 entries, odd  -> true
 *   hasAt(3, 'c')  entries <= 3 -> []         0 entries, even -> false
 *
 * A no-op `add` (value already present) or a no-op `delete` (value already
 * absent) appends nothing, so effective mutations on a single value strictly
 * alternate insert, delete, insert. `has` is therefore a parity check on
 * history length, not a search; `hasAt` binary-searches the history for the
 * count of entries at or below the snapshot id instead of just reading its
 * length.
 */

import { SnapshotSetInvalidInputError } from './errors'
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
 * `createSnapshot()` mints an id denoting the set's state at the moment of the
 * call. Later mutations never change any answer derived from an id minted at
 * or before that call — that is the one invariant the whole design exists to
 * hold. Only ids `createSnapshot()` returned are valid; `hasAt` and `valuesAt`
 * throw for anything else, including a version number the structure passed
 * through but never handed out as a snapshot id.
 *
 * All implementations mutate in place.
 */
export interface SnapshotSet<in out T> {
  /** Stable identifier for the implementation's storage layout. */
  readonly kind: SnapshotSetKind
  /** Number of values currently present. O(1). */
  readonly size: number
  /** Return `true` when the value is currently present. O(1) average. */
  readonly has: (value: T) => boolean
  /**
   * Insert a value. O(1) amortized.
   *
   * A no-op when the value is already present.
   *
   * @returns `true` when the value was not already present.
   */
  readonly add: (value: T) => boolean
  /**
   * Delete a value. O(1) average.
   *
   * A no-op when the value is not present.
   *
   * @returns `true` when the value was present and is now removed.
   */
  readonly delete: (value: T) => boolean
  /**
   * Iterate over the values present when the call was made, in
   * first-registration order. O(1) per step, O(n) total.
   *
   * The iterator covers the values present at call time; mutating the set
   * while iterating does not extend the walk.
   */
  readonly values: () => IterableIterator<T>
  /**
   * Mint an id denoting the set's state at this moment. O(1); nothing is
   * copied.
   *
   * Shares its counter with `add`/`delete`, so two `createSnapshot()` calls with no
   * intervening mutation return different ids that answer identically for
   * every value. Ids are strictly increasing across the structure's
   * lifetime.
   */
  readonly createSnapshot: () => number
  /**
   * Return `true` when the value was present at the given snapshot.
   * O(log h), where h is the number of times that value has toggled.
   *
   * @throws {SnapshotSetInvalidInputError} When `id` was never returned by `createSnapshot()`.
   */
  readonly hasAt: (id: number, value: T) => boolean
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
   * @throws {SnapshotSetInvalidInputError} When `id` was never returned by `createSnapshot()`.
   */
  readonly valuesAt: (id: number) => IterableIterator<T>
}

/**
 * Every storage layout this package provides, as a runtime value. Only
 * `'version-chain'` ships today.
 *
 * A single-entry list still earns its keep: it makes the enumeration uniform
 * with the other Knotkit packages, so a caller sweeping layouts writes the
 * same code here, and it gives a second layout one obvious place to land.
 */
export const SNAPSHOT_SET_KINDS = ['version-chain'] as const

/** Storage layouts provided by this package. Only `'version-chain'` ships today. */
export type SnapshotSetKind = (typeof SNAPSHOT_SET_KINDS)[number]

/**
 * Narrow an untrusted value to a {@link SnapshotSetKind}, against
 * {@link SNAPSHOT_SET_KINDS} rather than a second copy of the list. Internal
 * to this package: deserialization is the only caller.
 */
export function isSnapshotSetKind(value: unknown): value is SnapshotSetKind {
  return SNAPSHOT_SET_KINDS.some((kind) => kind === value)
}

/**
 * Collect the values present among the first `bound` registry indices, in
 * registry order. O(bound).
 *
 * Runs synchronously to completion before `values()` returns, so the result
 * is a frozen list unaffected by mutations performed after the call —
 * including a `delete` of a value that was present when `values()` was
 * invoked, which a live per-step parity read would otherwise silently drop
 * from the walk.
 */
function presentValues<T>(registry: ValueRegistry<T>, history: readonly number[][], bound: number): T[] {
  const values: T[] = []

  for (let index = 0; index < bound; index += 1) {
    if (history[index].length % 2 === 1) {
      values.push(registry.valueAt(index))
    }
  }

  return values
}

/**
 * Binary-search the upper bound (insertion point) of `id` over a strictly
 * increasing sequence of `length` keys, read through `keyAt`. O(log length).
 *
 * Shared by {@link countAtOrBelow} (keys are one value's toggle versions) and
 * `registeredCountAtOrBefore` in {@link buildSnapshotSet} (keys are each
 * value's first toggle version) — the same search over two different arrays.
 */
function upperBound(length: number, keyAt: (index: number) => number, id: number): number {
  let low = 0
  let high = length

  while (low < high) {
    const mid = (low + high) >>> 1

    if (keyAt(mid) <= id) {
      low = mid + 1
    } else {
      high = mid
    }
  }

  return low
}

/**
 * Count the entries of a strictly increasing array that are at or below
 * `id`. O(log entries.length).
 */
function countAtOrBelow(entries: readonly number[], id: number): number {
  return upperBound(entries.length, (index) => entries[index], id)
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
 * The state a {@link SnapshotSet} closure holds, gathered into one shape so
 * `serializeSnapshotSet`/`deserializeSnapshotSet` (`./serialization.ts`) can read and rebuild it
 * without the public `SnapshotSet<T>` interface exposing any of it. The
 * interface intentionally has no accessor for the toggle history, the minted
 * ids, or the version counter — those are storage encoding, not contract —
 * so this type and the two functions below exist solely to give
 * `serialization.ts` a narrow, explicit back door.
 */
export interface InternalState<T> {
  readonly registry: ValueRegistry<T>
  /** One toggle-version list per registered value, indexed the same way as the registry. */
  readonly history: number[][]
  /** Ids `createSnapshot()` has returned, in the order they were minted (ascending). */
  readonly mintedIds: Set<number>
  version: number
  size: number
}

/**
 * Key under which {@link buildSnapshotSet} attaches a {@link SnapshotSet}'s
 * {@link InternalState} directly to the returned object, read back by
 * {@link getInternalState}.
 *
 * This is the mechanism chosen so `serializeSnapshotSet`/`deserializeSnapshotSet` can reach
 * state that has no place in the public interface, without widening that
 * interface or resorting to `instanceof`-style dispatch. Only
 * `./serialization.ts` is expected to call the two functions below; nothing
 * here is re-exported from `src/index.ts`.
 *
 * `Symbol.for` (the global symbol registry), not a plain module-scoped
 * `Symbol()` or a module-scoped `WeakMap`, because either of those is keyed
 * to *this specific loaded copy* of the module: two copies of `@knotkit/snapshot-set`
 * loaded into the same realm (a hoisting mismatch, a bundler duplicating the
 * package) would each mint a distinct plain symbol or `WeakMap`, so a
 * `SnapshotSet` built by one copy would fail `getInternalState` under the
 * other. `Symbol.for` resolves to the same symbol value across every module
 * copy in the same realm, matching this repo's own convention of dispatching
 * on a serializable discriminant rather than on identity that "does not
 * survive serialization, realms, or duplicate bundle copies."
 *
 * Reading or writing state through this key is unsupported and unversioned:
 * only `deserializeSnapshotSet()` validates untrusted input, so mutating state reached
 * this way can silently break an invariant `SnapshotSet`'s methods assume.
 */
const INTERNAL_STATE_KEY = Symbol.for('@knotkit/snapshot-set/internal-state@1')

interface WithInternalState<T> {
  [INTERNAL_STATE_KEY]?: InternalState<T>
}

/**
 * Read the {@link InternalState} backing a {@link SnapshotSet}. Internal to
 * this package; only `./serialization.ts` calls it.
 *
 * @throws {SnapshotSetInvalidInputError} When `set` was not produced by this
 * module's own factories. Unreachable for any `SnapshotSet<T>` returned by
 * {@link snapshotSet} or {@link restoreSnapshotSet}.
 */
export function getInternalState<T>(set: SnapshotSet<T>): InternalState<T> {
  const state = (set as WithInternalState<T>)[INTERNAL_STATE_KEY]

  if (state === undefined) {
    throw new SnapshotSetInvalidInputError(
      'FOREIGN_SNAPSHOT_SET',
      'No internal state registered for this SnapshotSet: it was not produced by snapshotSet() or restoreSnapshotSet()',
    )
  }

  return state
}

/**
 * Build the `SnapshotSet<T>` object and its methods around a given
 * {@link InternalState}, attaching it under {@link INTERNAL_STATE_KEY}.
 * Shared by {@link snapshotSet} (fresh state, then replay an initial
 * iterable) and {@link restoreSnapshotSet} (state rebuilt directly from a
 * validated serialized payload, no replay).
 */
function buildSnapshotSet<T>(state: InternalState<T>): SnapshotSet<T> {
  const { registry, history } = state

  /**
   * Toggle the registry entry at `index` when its current parity matches
   * `requiredParity` (0 = absent, 1 = present): bump the version, append it
   * to the entry's history, and adjust `state.size` by `sizeDelta`. Returns
   * whether the toggle was effective. Shared by `add` and `delete`, which
   * differ only in the parity they require and the direction of the size
   * change.
   */
  function toggle(index: number, requiredParity: 0 | 1, sizeDelta: 1 | -1): boolean {
    const entries = history[index]

    if (entries.length % 2 !== requiredParity) {
      return false
    }

    state.version += 1
    entries.push(state.version)
    state.size += sizeDelta

    return true
  }

  function add(value: T): boolean {
    let index = registry.indexOf(value)

    if (index === undefined) {
      index = registry.register(value)
      history.push([])
    }

    return toggle(index, 0, 1)
  }

  function deleteValue(value: T): boolean {
    const index = registry.indexOf(value)

    if (index === undefined) {
      return false
    }

    return toggle(index, 1, -1)
  }

  function has(value: T): boolean {
    const index = registry.indexOf(value)

    if (index === undefined) {
      return false
    }

    return history[index].length % 2 === 1
  }

  function assertMinted(id: number): void {
    if (!state.mintedIds.has(id)) {
      throw new SnapshotSetInvalidInputError(
        'SNAPSHOT_ID_NOT_MINTED',
        `Snapshot id ${id} was never returned by createSnapshot()`,
      )
    }
  }

  function createSnapshot(): number {
    state.version += 1
    state.mintedIds.add(state.version)

    return state.version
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
   * Sound because first-registration order makes a value's first toggle
   * version strictly increasing by registry index, so this is the cutoff
   * beyond which no value can possibly be present at `id`.
   */
  function registeredCountAtOrBefore(id: number): number {
    return upperBound(registry.size, (index) => history[index][0], id)
  }

  function valuesAt(id: number): IterableIterator<T> {
    assertMinted(id)

    return historicalValues(registry, history, registeredCountAtOrBefore(id), id)
  }

  const set: SnapshotSet<T> = {
    kind: 'version-chain',

    get size(): number {
      return state.size
    },

    has,
    add,
    delete: deleteValue,

    values: (): IterableIterator<T> => presentValues(registry, history, registry.size).values(),

    createSnapshot,
    hasAt,
    valuesAt,
  }

  // Non-enumerable: excluded from `Object.keys`, `for...in`, `JSON.stringify`,
  // and object-spread/`Object.assign` copies of `set`, so it does not leak
  // into the public surface those operations observe.
  Object.defineProperty(set, INTERNAL_STATE_KEY, {
    value: state,
    enumerable: false,
  })

  return set
}

/**
 * Create a {@link SnapshotSet} backed by one toggle-version history per value,
 * optionally pre-populated from an iterable.
 *
 * Diverges from `@knotkit/disjoint-set`'s growable factories: a duplicate
 * value in the initial iterable is a silent no-op, matching `add`'s
 * no-op-on-present rule, rather than a throw.
 *
 * @param values - Values to insert, in iteration order.
 */
export function snapshotSet<T>(values?: Iterable<T>): SnapshotSet<T> {
  const state: InternalState<T> = {
    registry: createValueRegistry<T>(),
    history: [],
    mintedIds: new Set<number>(),
    version: 0,
    size: 0,
  }

  const set = buildSnapshotSet(state)

  if (values !== undefined) {
    for (const value of values) {
      set.add(value)
    }
  }

  return set
}

/**
 * Rebuild a {@link SnapshotSet} directly from pre-built {@link InternalState} —
 * registry entries, per-value history, minted ids, and version already
 * computed — bypassing `add`/`delete` replay entirely. Internal to this
 * package; only `./serialization.ts` calls it, so a restored structure's
 * version numbers and minted ids are exact, not recomputed from a replayed
 * mutation sequence.
 */
export function restoreSnapshotSet<T>(state: InternalState<T>): SnapshotSet<T> {
  return buildSnapshotSet(state)
}

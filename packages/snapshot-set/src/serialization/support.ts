import { SnapshotSetParseError } from '../errors'
import { type ValueRegistry, createValueRegistry } from '../internal/value-registry'
import type { InternalState, SnapshotSet, SnapshotSetKind } from '../snapshot-set'
import { getInternalState, restoreSnapshotSet } from '../snapshot-set'

export interface SnapshotSetState<T> {
  readonly values: readonly T[]
  readonly history: readonly (readonly number[])[]
  readonly snapshots: readonly number[]
  readonly version: number
}

export interface CapturedSnapshotSet<T> extends SnapshotSetState<T> {
  readonly kind: SnapshotSetKind
}

/**
 * State a decoder has already validated entry by entry, in arrays it allocated
 * itself and hands over. {@link restoreValidatedSnapshotSetState} adopts them
 * instead of re-checking and re-copying what the decoder just proved.
 */
export interface ValidatedSnapshotSetState<T> {
  /** Decoded values, still to be checked for duplicates. */
  readonly values: readonly T[]
  /** One strictly increasing toggle list per value, each entry at most `version`. */
  readonly history: number[][]
  /** Minted ids, ascending, each at most `version`. */
  readonly snapshots: readonly number[]
  /** The version counter, a non-negative safe integer. */
  readonly version: number
  /** Number of values currently present, the sum of the history parities. */
  readonly size: number
}

interface UnknownSnapshotSetState<T = unknown> {
  readonly values: readonly T[]
  readonly history: readonly unknown[]
  readonly snapshots: readonly unknown[]
  readonly version: unknown
}

/** Allocate fixed-length packed output that the caller fills by index. */
function preallocateArray<T>(length: number): T[] {
  // oxlint-disable-next-line unicorn/no-new-array
  return new Array<T>(length)
}

/** Copy all identity-bearing state required by both serialization formats. */
export function captureSnapshotSet<T>(set: SnapshotSet<T>): CapturedSnapshotSet<T> {
  const state = getInternalState(set)

  return {
    kind: set.kind,
    values: [...state.registry.values()],
    history: state.history.map((entries) => entries.slice()),
    snapshots: [...state.mintedIds],
    version: state.version,
  }
}

/** Validate, defensively copy, and rebuild a snapshot set in one state walk. */
export function restoreSnapshotSetState<T>(
  value: UnknownSnapshotSetState<T>,
  isValue?: (value: unknown) => value is T,
): SnapshotSet<T> {
  if (!isSafeNonNegativeInteger(value.version)) {
    throw new SnapshotSetParseError(
      'INVALID_VERSION',
      'A serialized snapshot set must carry a version that is a non-negative safe integer',
    )
  }

  if (value.values.length !== value.history.length) {
    throw new SnapshotSetParseError(
      'VALUES_HISTORY_LENGTH_MISMATCH',
      `A serialized snapshot set must carry one history entry per value, but value count ${value.values.length} and history count ${value.history.length} differ`,
    )
  }

  const snapshots = preallocateArray<number>(value.snapshots.length)
  for (let index = 0; index < value.snapshots.length; index += 1) {
    const id = value.snapshots[index]
    if (!isSafeNonNegativeInteger(id)) {
      throw new SnapshotSetParseError(
        'INVALID_SNAPSHOTS',
        'A serialized snapshot set must carry a snapshots array of non-negative safe integers',
      )
    }
    if (id > value.version) {
      throw new SnapshotSetParseError(
        'SNAPSHOT_EXCEEDS_VERSION',
        `Serialized snapshot at index ${index} has id ${id}, greater than the serialized version ${value.version}`,
      )
    }
    snapshots[index] = id
  }

  const history = preallocateArray<number[]>(value.history.length)
  let size = 0
  let previousFirstToggle = -1
  for (let index = 0; index < value.history.length; index += 1) {
    const entries = value.history[index]
    if (!Array.isArray(entries)) {
      throw new SnapshotSetParseError(
        'INVALID_HISTORY_ENTRY',
        `Serialized history entry at index ${index} must be an array of non-negative safe integers`,
      )
    }
    if (entries.length === 0) {
      throw new SnapshotSetParseError(
        'EMPTY_HISTORY_ENTRY',
        `Serialized history for value at index ${index} must not be empty`,
      )
    }

    const copiedEntries = preallocateArray<number>(entries.length)
    let previousEntry = -1
    for (let entryIndex = 0; entryIndex < entries.length; entryIndex += 1) {
      const entry = entries[entryIndex]
      if (!isSafeNonNegativeInteger(entry)) {
        throw new SnapshotSetParseError(
          'INVALID_HISTORY_ENTRY',
          `Serialized history entry at index ${index} must be an array of non-negative safe integers`,
        )
      }
      if (entryIndex > 0 && entry <= previousEntry) {
        throw new SnapshotSetParseError(
          'HISTORY_NOT_STRICTLY_INCREASING',
          `Serialized history for value at index ${index} is not strictly increasing`,
        )
      }
      if (entry > value.version) {
        throw new SnapshotSetParseError(
          'HISTORY_EXCEEDS_VERSION',
          `Serialized history for value at index ${index} contains toggle version ${entry}, greater than the serialized version ${value.version}`,
        )
      }
      copiedEntries[entryIndex] = entry
      previousEntry = entry
    }

    const firstToggle = copiedEntries[0]
    if (firstToggle <= previousFirstToggle) {
      throw new SnapshotSetParseError(
        'HISTORY_ORDER_VIOLATION',
        `Serialized history for value at index ${index} starts at toggle version ${firstToggle}, which is not greater than the previous value's first toggle version ${previousFirstToggle}`,
      )
    }
    previousFirstToggle = firstToggle
    history[index] = copiedEntries
    size += copiedEntries.length % 2
  }

  const registry = registerValues(value.values, isValue)

  snapshots.sort((left, right) => left - right)
  const state: InternalState<T> = {
    registry,
    history,
    mintedIds: new Set(snapshots),
    version: value.version,
    size,
  }
  return restoreSnapshotSet(state)
}

/**
 * Rebuild a snapshot set from state a decoder has already validated, adopting
 * its history arrays instead of walking and copying them a second time.
 *
 * The binary decoder proves every rule {@link restoreSnapshotSetState} proves —
 * entry range and ordering, the cross-value first-toggle ordering, and the
 * `version` bounds — while it expands its delta runs, so repeating that walk
 * here would only cost a second traversal and a second copy of every entry
 * list. Duplicate detection stays here, because it is the one rule a decoder
 * cannot settle before its values are materialized.
 *
 * @throws {SnapshotSetParseError} With `DUPLICATE_VALUE` when two values are
 * `SameValueZero`-equal.
 */
export function restoreValidatedSnapshotSetState<T>(state: ValidatedSnapshotSetState<T>): SnapshotSet<T> {
  const internal: InternalState<T> = {
    registry: registerValues(state.values),
    history: state.history,
    mintedIds: new Set(state.snapshots),
    version: state.version,
    size: state.size,
  }
  return restoreSnapshotSet(internal)
}

/**
 * Register every value in order, rejecting a duplicate and, when a guard is
 * supplied, a value that fails it.
 *
 * @throws {SnapshotSetParseError} With `INVALID_VALUE` or `DUPLICATE_VALUE`.
 */
function registerValues<T>(values: readonly T[], isValue?: (value: unknown) => value is T): ValueRegistry<T> {
  const registry = createValueRegistry<T>()
  for (let index = 0; index < values.length; index += 1) {
    const element = values[index]
    if (isValue !== undefined && !isValue(element)) {
      throw new SnapshotSetParseError('INVALID_VALUE', `Serialized value at index ${index} failed validation`)
    }
    if (registry.has(element)) {
      throw new SnapshotSetParseError(
        'DUPLICATE_VALUE',
        `Serialized snapshot set contains a duplicate value at index ${index}`,
      )
    }
    registry.register(element)
  }
  return registry
}

function isSafeNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER
}

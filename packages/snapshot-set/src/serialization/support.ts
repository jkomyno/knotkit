import { SnapshotSetParseError } from '../errors'
import { createValueRegistry } from '../internal/value-registry'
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

interface UnknownSnapshotSetState {
  readonly values: readonly unknown[]
  readonly history: readonly unknown[]
  readonly snapshots: readonly unknown[]
  readonly version: unknown
}

/** Copy all identity-bearing state required by both serialization formats. */
export function captureSnapshotSet<T>(set: SnapshotSet<T>): CapturedSnapshotSet<T> {
  const state = getInternalState(set)
  return {
    kind: set.kind,
    values: [...state.registry.values()],
    history: state.history.map((entries) => [...entries]),
    snapshots: [...state.mintedIds],
    version: state.version,
  }
}

/** Validate histories, snapshot ids, version, and SameValueZero uniqueness. */
export function assertSnapshotSetState(value: UnknownSnapshotSetState): asserts value is SnapshotSetState<unknown> {
  if (!isSafeNonNegativeInteger(value.version)) {
    throw new SnapshotSetParseError(
      'INVALID_VERSION',
      'A serialized snapshot set must carry a version that is a non-negative safe integer',
    )
  }

  if (!value.snapshots.every(isSafeNonNegativeInteger)) {
    throw new SnapshotSetParseError(
      'INVALID_SNAPSHOTS',
      'A serialized snapshot set must carry a snapshots array of non-negative safe integers',
    )
  }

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
      previousEntry = entry
    }

    const firstToggle = entries[0]
    if (firstToggle <= previousFirstToggle) {
      throw new SnapshotSetParseError(
        'HISTORY_ORDER_VIOLATION',
        `Serialized history for value at index ${index} starts at toggle version ${firstToggle}, which is not greater than the previous value's first toggle version ${previousFirstToggle}`,
      )
    }
    previousFirstToggle = firstToggle
  }

  for (let index = 0; index < value.snapshots.length; index += 1) {
    const id = value.snapshots[index]
    if (id > value.version) {
      throw new SnapshotSetParseError(
        'SNAPSHOT_EXCEEDS_VERSION',
        `Serialized snapshot at index ${index} has id ${id}, greater than the serialized version ${value.version}`,
      )
    }
  }

  const seen = new Set<unknown>()
  for (let index = 0; index < value.values.length; index += 1) {
    const element = value.values[index]
    if (seen.has(element)) {
      throw new SnapshotSetParseError(
        'DUPLICATE_VALUE',
        `Serialized snapshot set contains a duplicate value at index ${index}`,
      )
    }
    seen.add(element)
  }
}

/** Rebuild a snapshot set directly from validated state without replaying mutations. */
export function restoreSnapshotSetState<T>(serialized: SnapshotSetState<T>): SnapshotSet<T> {
  const registry = createValueRegistry<T>()
  for (const value of serialized.values) registry.register(value)

  const history = serialized.history.map((entries) => [...entries])
  const state: InternalState<T> = {
    registry,
    history,
    mintedIds: new Set(serialized.snapshots.toSorted((left, right) => left - right)),
    version: serialized.version,
    size: history.reduce((count, entries) => count + (entries.length % 2), 0),
  }
  return restoreSnapshotSet(state)
}

function isSafeNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER
}

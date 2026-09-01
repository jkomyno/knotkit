import { assertElements, safeString } from '@knotkit/errors'
import { SnapshotSetParseError } from '../errors'
import { createValueRegistry } from '../internal/value-registry'
import type { InternalState, SnapshotSet, SnapshotSetKind } from '../snapshot-set'
import { getInternalState, isSnapshotSetKind, restoreSnapshotSet } from '../snapshot-set'

const SERIALIZED_SCHEMA_VERSION = 1

/**
 * A plain, inert description of a {@link SnapshotSet}. It holds no behavior
 * and no reference to the structure it came from, so it can be stored,
 * compared, structurally cloned, or sent through `postMessage`. It survives
 * `JSON.stringify` when the values themselves do.
 *
 * `values` lists every value ever registered, in first-registration order,
 * including values currently absent — a value's `history` alone determines
 * whether it is present at any given version, so reconstructing that requires
 * every registered value, not just the current members. `history[i]` is the
 * strictly increasing toggle-version list for `values[i]`. `snapshots` is
 * every id `createSnapshot()` has minted, ascending. `version` is the current
 * version counter.
 *
 * Serialization here is **faithful, not canonical**: two structures
 * with identical observable behavior can serialize differently if they took
 * different mutation paths. An `add` followed by a `delete` of the same value
 * between two snapshots leaves two toggle entries behind that a canonicalized
 * form would collapse away, but canonicalizing would mean renumbering
 * versions — and a caller may be holding an id minted under the old
 * numbering. `@knotkit/disjoint-set`'s serialization is canonical instead,
 * because it exposes no ids: nothing constrains it to preserve a numbering
 * scheme, so two structures with the same partition always serialize
 * identically.
 */
export interface SerializedSnapshotSet<T> {
  /** Wire-schema version. */
  readonly schemaVersion: 1
  /** The storage layout to restore. Only `'version-chain'` exists today. */
  readonly kind: SnapshotSetKind
  /** Every registered value, in first-registration order, including currently absent ones. */
  readonly values: readonly T[]
  /** The toggle-version history of the value at the same position, strictly increasing. */
  readonly history: readonly (readonly number[])[]
  /** Every id `createSnapshot()` has minted, ascending. */
  readonly snapshots: readonly number[]
  /** The current version counter. */
  readonly version: number
}

/** Runtime decoding options for data whose value type is not yet known. */
export interface DeserializeSnapshotSetOptions<T> {
  /** Prove the type of every decoded value. */
  readonly isValue: (value: unknown) => value is T
}

/**
 * Capture a {@link SnapshotSet} as a {@link SerializedSnapshotSet}. O(k + m)
 * time and space, where k is the number of registered values and m is the
 * total number of effective mutations recorded across their histories — a
 * direct dump of what is already stored, no search involved.
 *
 * Every registered value is captured, including ones currently absent, and
 * every minted snapshot id is captured, so a restored structure answers
 * `has`, `hasAt`, `values`, and `valuesAt` identically to the original —
 * including for ids the caller already held before calling `serializeSnapshotSetJson`.
 */
export function serializeSnapshotSetJson<T>(set: SnapshotSet<T>): SerializedSnapshotSet<T> {
  const state = getInternalState(set)
  const values = [...state.registry.values()]
  const history = state.history.map((entries) => [...entries])
  // `mintedIds` is always populated in ascending order — by `createSnapshot()`,
  // which only ever inserts a strictly larger version, and by `restore`
  // below, which sorts once while decoding — so `Set` insertion order
  // (which `[...state.mintedIds]` reflects) is already ascending here.
  const snapshots = [...state.mintedIds]

  return {
    schemaVersion: SERIALIZED_SCHEMA_VERSION,
    kind: set.kind,
    values,
    history,
    snapshots,
    version: state.version,
  }
}

/**
 * Whether `value` is safe to use as a version or toggle-version number: a
 * non-negative integer below `Number.MAX_SAFE_INTEGER`. Rejecting exactly
 * `Number.MAX_SAFE_INTEGER` keeps every restored counter able to take at
 * least one more `+= 1` without losing precision and silently minting a
 * duplicate id.
 */
function isSafeNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER
}

function validateSerialized(value: unknown): asserts value is SerializedSnapshotSet<unknown> {
  if (typeof value !== 'object' || value === null) {
    throw new SnapshotSetParseError('INVALID_SHAPE', 'A serialized snapshot set must be an object')
  }

  const candidate = value as Record<string, unknown>

  if (candidate.schemaVersion !== SERIALIZED_SCHEMA_VERSION) {
    throw new SnapshotSetParseError(
      'UNSUPPORTED_SCHEMA_VERSION',
      `Unsupported snapshot-set schema version: ${safeString(candidate.schemaVersion)}`,
    )
  }

  if (!isSnapshotSetKind(candidate.kind)) {
    throw new SnapshotSetParseError('UNKNOWN_KIND', `Unknown snapshot-set kind: ${safeString(candidate.kind)}`)
  }

  if (!Array.isArray(candidate.values)) {
    throw new SnapshotSetParseError('MISSING_VALUES', 'A serialized snapshot set must carry a values array')
  }

  if (!Array.isArray(candidate.history)) {
    throw new SnapshotSetParseError('MISSING_HISTORY', 'A serialized snapshot set must carry a history array')
  }

  if (candidate.values.length !== candidate.history.length) {
    throw new SnapshotSetParseError(
      'VALUES_HISTORY_LENGTH_MISMATCH',
      `A serialized snapshot set must carry one history entry per value, but value count ${candidate.values.length} and history count ${candidate.history.length} differ`,
    )
  }

  if (!Array.isArray(candidate.snapshots) || !candidate.snapshots.every(isSafeNonNegativeInteger)) {
    throw new SnapshotSetParseError(
      'INVALID_SNAPSHOTS',
      'A serialized snapshot set must carry a snapshots array of non-negative safe integers',
    )
  }

  if (!isSafeNonNegativeInteger(candidate.version)) {
    throw new SnapshotSetParseError(
      'INVALID_VERSION',
      'A serialized snapshot set must carry a version that is a non-negative safe integer',
    )
  }

  const { history, snapshots, version } = candidate

  // Tracks the previous value's first toggle version, so this loop enforces
  // the cross-value invariant `registeredCountAtOrBefore`'s binary search
  // depends on: a value's first toggle version is strictly increasing by
  // registry index. Without this check, a payload could pass every
  // per-value history check individually while still breaking `valuesAt`.
  let previousFirstToggle = -1

  for (let index = 0; index < history.length; index += 1) {
    const entries = history[index]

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

    // Fused into one pass: type/range, strictly-increasing, and
    // version-bound checks each entry once instead of walking `entries`
    // twice (an `.every()` pass, then a separate `for` pass).
    let previousEntry = -1
    let firstToggle = -1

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

      if (entry > version) {
        throw new SnapshotSetParseError(
          'HISTORY_EXCEEDS_VERSION',
          `Serialized history for value at index ${index} contains toggle version ${entry}, greater than the serialized version ${version}`,
        )
      }

      if (entryIndex === 0) {
        firstToggle = entry
      }

      previousEntry = entry
    }

    if (firstToggle <= previousFirstToggle) {
      throw new SnapshotSetParseError(
        'HISTORY_ORDER_VIOLATION',
        `Serialized history for value at index ${index} starts at toggle version ${firstToggle}, which is not greater than the previous value's first toggle version ${previousFirstToggle}`,
      )
    }

    previousFirstToggle = firstToggle
  }

  for (let index = 0; index < snapshots.length; index += 1) {
    const id = snapshots[index]

    if (id > version) {
      throw new SnapshotSetParseError(
        'SNAPSHOT_EXCEEDS_VERSION',
        `Serialized snapshot at index ${index} has id ${id}, greater than the serialized version ${version}`,
      )
    }
  }

  const seen = new Set<unknown>()

  for (let index = 0; index < candidate.values.length; index += 1) {
    const element = candidate.values[index]

    if (seen.has(element)) {
      throw new SnapshotSetParseError(
        'DUPLICATE_VALUE',
        `Serialized snapshot set contains a duplicate value at index ${index}`,
      )
    }

    seen.add(element)
  }
}

function restore<T>(serialized: SerializedSnapshotSet<T>): SnapshotSet<T> {
  const registry = createValueRegistry<T>()

  for (const value of serialized.values) {
    registry.register(value)
  }

  const history = serialized.history.map((entries) => [...entries])
  // Sorted once here, rather than on every later `serializeSnapshotSetJson()` call, so a
  // hand-crafted out-of-order `snapshots` payload can't leave `mintedIds`
  // insertion order (and therefore future `serializeSnapshotSetJson()` output) unsorted.
  const mintedIds = new Set(serialized.snapshots.toSorted((a, b) => a - b))
  // Recomputed from history parity rather than trusted from the payload, so a
  // corrupted or malicious payload cannot assert a cardinality its own toggle
  // history contradicts.
  const size = history.reduce((count, entries) => count + (entries.length % 2), 0)

  const state: InternalState<T> = {
    registry,
    history,
    mintedIds,
    version: serialized.version,
    size,
  }

  return restoreSnapshotSet(state)
}

/**
 * Rebuild a {@link SnapshotSet} from a {@link SerializedSnapshotSet}. O(k + m)
 * time, where k is the number of registered values and m is the total number
 * of toggle entries.
 *
 * A round trip through `serializeSnapshotSetJson` and `deserializeSnapshotSetJson` preserves `kind`,
 * `size`, `values()` order, and every `hasAt`/`valuesAt` answer for every id
 * minted before serialization — including ids the caller held onto. A further
 * `createSnapshot()` on the restored structure mints an id greater than every
 * restored id, because the version counter is restored exactly, not
 * recomputed by replaying `add`/`delete`.
 *
 * Untyped input produces a `SnapshotSet<unknown>`. Pass a value type guard to
 * validate decoded values and recover a narrower value type.
 *
 * @param serialized - The structure to restore, either statically typed or
 * decoded as `unknown`.
 * @param options - Runtime decoding options for untyped input.
 * @throws {SnapshotSetParseError} When the serialized shape is malformed: a
 * non-object payload, an unknown `kind`, a `values`/`history` length
 * mismatch, a version or toggle-version entry that is not a non-negative safe
 * integer, a history entry that is empty or not strictly increasing, a
 * history or snapshot entry above `version`, a value's first toggle version
 * not strictly greater than the previous value's, a duplicate value, or (with
 * `options.isValue` supplied) a value that fails validation. Distinguish
 * causes with `error.code`, one of {@link SnapshotSetErrorCode}.
 */
export function deserializeSnapshotSetJson<T>(serialized: SerializedSnapshotSet<T>): SnapshotSet<T>
export function deserializeSnapshotSetJson<T>(
  serialized: unknown,
  options: DeserializeSnapshotSetOptions<T>,
): SnapshotSet<T>
export function deserializeSnapshotSetJson(serialized: unknown): SnapshotSet<unknown>
export function deserializeSnapshotSetJson<T>(
  serialized: unknown,
  options?: DeserializeSnapshotSetOptions<T>,
): SnapshotSet<T> | SnapshotSet<unknown> {
  validateSerialized(serialized)

  if (options !== undefined) {
    const { values } = serialized
    assertElements(
      values,
      options.isValue,
      (invalidIndex) =>
        new SnapshotSetParseError('INVALID_VALUE', `Serialized value at index ${invalidIndex} failed validation`),
    )

    return restore({ ...serialized, values })
  }

  return restore(serialized)
}

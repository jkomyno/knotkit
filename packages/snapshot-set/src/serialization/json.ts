import { safeString } from 'knotkit/errors'
import { SnapshotSetParseError } from '../errors'
import type { SnapshotSet, SnapshotSetKind } from '../snapshot-set'
import { isSnapshotSetKind } from '../snapshot-set'
import {
  SERIALIZED_SCHEMA_VERSION,
  isSupportedSchemaVersion,
  parseArray,
  parseJsonShape,
  summarizeIssues,
} from './schemas'
import { type UnknownSnapshotSetState, captureSnapshotSet, restoreSnapshotSetState } from './support'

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
 * numbering. `knotkit/disjoint-set`'s serialization is canonical instead,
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
export interface DeserializeSnapshotSetJsonOptions<T> {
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
  const captured = captureSnapshotSet(set)

  return {
    schemaVersion: SERIALIZED_SCHEMA_VERSION,
    ...captured,
  }
}

function parseSerializedSnapshotSet(value: unknown): UnknownSnapshotSetState {
  if (value instanceof Uint8Array) {
    throw new SnapshotSetParseError(
      'WRONG_FORMAT',
      'deserializeSnapshotSetJson accepts object projections; use deserializeSnapshotSet for binary artifacts',
    )
  }

  const parsedShape = parseJsonShape(value)

  if (!parsedShape.success) {
    throw new SnapshotSetParseError(
      'INVALID_SHAPE',
      `A serialized snapshot set must be an object: ${summarizeIssues(parsedShape.error)}`,
    )
  }

  const shape = parsedShape.data

  if (!isSupportedSchemaVersion(shape.schemaVersion)) {
    throw new SnapshotSetParseError(
      'UNSUPPORTED_SCHEMA_VERSION',
      `Unsupported snapshot-set schema version: ${safeString(shape.schemaVersion)}`,
    )
  }

  if (!isSnapshotSetKind(shape.kind)) {
    throw new SnapshotSetParseError('UNKNOWN_KIND', `Unknown snapshot-set kind: ${safeString(shape.kind)}`)
  }

  const parsedValues = parseArray(shape.values)

  if (!parsedValues.success) {
    throw new SnapshotSetParseError(
      'MISSING_VALUES',
      `A serialized snapshot set must carry a values array: ${summarizeIssues(parsedValues.error)}`,
    )
  }

  const values = parsedValues.data
  const parsedHistory = parseArray(shape.history)

  if (!parsedHistory.success) {
    throw new SnapshotSetParseError(
      'MISSING_HISTORY',
      `A serialized snapshot set must carry a history array: ${summarizeIssues(parsedHistory.error)}`,
    )
  }

  const history = parsedHistory.data

  if (values.length !== history.length) {
    throw new SnapshotSetParseError(
      'VALUES_HISTORY_LENGTH_MISMATCH',
      `A serialized snapshot set must carry one history entry per value, but value count ${values.length} and history count ${history.length} differ`,
    )
  }

  const parsedSnapshots = parseArray(shape.snapshots)

  if (!parsedSnapshots.success) {
    throw new SnapshotSetParseError(
      'INVALID_SNAPSHOTS',
      `A serialized snapshot set must carry a snapshots array of non-negative safe integers: ${summarizeIssues(parsedSnapshots.error)}`,
    )
  }

  return { values, history, snapshots: parsedSnapshots.data, version: shape.version }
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
  options: DeserializeSnapshotSetJsonOptions<T>,
): SnapshotSet<T>
export function deserializeSnapshotSetJson(serialized: unknown): SnapshotSet<unknown>

export function deserializeSnapshotSetJson<T>(
  serialized: unknown,
  options?: DeserializeSnapshotSetJsonOptions<T>,
): SnapshotSet<T> | SnapshotSet<unknown> {
  const state = parseSerializedSnapshotSet(serialized)

  if (options !== undefined) {
    return restoreSnapshotSetState(state, options.isValue)
  }

  return restoreSnapshotSetState(state)
}

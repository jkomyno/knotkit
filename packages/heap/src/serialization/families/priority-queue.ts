/*
 * Serialization for the priority-queue family — both binary (`binary-priority-queue-*`)
 * and k-ary (`k-priority-queue-*`) layouts, mirroring `../priority-queue.ts`'s own
 * binary+k-ary split by discriminant rather than by module. See
 * `../serialization.ts`'s header comment for the comparator-blind,
 * faithful-not-reheapified contract every serialization module in this
 * package shares.
 */

import { readInternalState } from '../../binary-heap'
import { HeapInvalidInputError, HeapParseError } from '../../errors'
import type { Order } from '../../order'
import {
  type BinaryPriorityQueueKind,
  type KPriorityQueueKind,
  type PQEntry,
  type PriorityQueue,
  restoreBinaryPriorityQueue,
  restoreKPriorityQueue,
} from '../../priority-queue'
import {
  SERIALIZED_SCHEMA_VERSION,
  asRecord,
  assertSerializedEntryInvariant,
  isSafeArity,
  requireArray,
  safeString,
} from './support'

/**
 * A plain, inert snapshot of a binary priority queue: the internal entry
 * array as `[key, value]` tuples, in exact internal heap order. Values are
 * unique across the array; duplicate keys are as legal as on a live queue.
 */
export interface SerializedBinaryPriorityQueue<K, V> {
  /** Wire-schema version. */
  readonly schemaVersion: 1
  /** The storage layout and extraction direction to restore. */
  readonly kind: BinaryPriorityQueueKind
  /** The internal entries as `[key, value]` tuples, in exact internal heap order. */
  readonly entries: readonly (readonly [K, V])[]
}

/**
 * A plain, inert snapshot of a k-ary priority queue, adding the layout's
 * `arity` to the binary shape.
 */
export interface SerializedKPriorityQueue<K, V> {
  /** Wire-schema version. */
  readonly schemaVersion: 1
  /** The storage layout and extraction direction to restore. */
  readonly kind: KPriorityQueueKind
  /** Children per node, as the factory fixed it. */
  readonly arity: number
  /** The internal entries as `[key, value]` tuples, in exact internal heap order. */
  readonly entries: readonly (readonly [K, V])[]
}

/** Any serialized priority queue this package produces: binary or k-ary, min or max. */
export type SerializedPriorityQueue<K, V> = SerializedBinaryPriorityQueue<K, V> | SerializedKPriorityQueue<K, V>

/** Runtime decoding options for priority-queue payloads whose key and value types are not yet known. */
export interface DeserializePriorityQueueJsonOptions<K, V> {
  /** Prove the type of every decoded key. */
  readonly isKey: (value: unknown) => value is K
  /** Prove the type of every decoded value. */
  readonly isValue: (value: unknown) => value is V
}

/**
 * The validated priority-queue payload: kind narrowed to the priority-queue
 * family, arity present exactly when the kind is k-ary, entries still
 * untyped pairs.
 */
type PriorityQueueLayout =
  | { readonly kind: BinaryPriorityQueueKind; readonly entries: readonly unknown[] }
  | { readonly kind: KPriorityQueueKind; readonly arity: number; readonly entries: readonly unknown[] }

/**
 * Validate the untyped shape of a priority-queue payload: object,
 * priority-queue-family kind, array `entries`, and — for the k-ary kinds
 * only — a safe arity. Extra fields are ignored.
 */
function validatePriorityQueuePayload(value: unknown): PriorityQueueLayout {
  const candidate = asRecord(value, 'priority queue')
  const { kind } = candidate

  if (kind === 'binary-priority-queue-min' || kind === 'binary-priority-queue-max') {
    const entries = requireArray(candidate, 'entries', kind, 'MISSING_ENTRIES', 'priority queue')

    return { kind, entries }
  }

  if (kind === 'k-priority-queue-min' || kind === 'k-priority-queue-max') {
    const entries = requireArray(candidate, 'entries', kind, 'MISSING_ENTRIES', 'priority queue')
    const { arity } = candidate

    if (!isSafeArity(arity)) {
      throw new HeapParseError(
        'INVALID_ARITY',
        `Serialized k-ary priority-queue arity must be a safe integer >= 2, got ${safeString(arity)}`,
      )
    }

    return { kind, arity, entries }
  }

  throw new HeapParseError('UNKNOWN_KIND', `Unknown priority-queue kind: ${safeString(kind)}`)
}

/**
 * Capture a priority queue as a {@link SerializedPriorityQueue}. O(n) time
 * and space — the internal entries copied to fresh `[key, value]` tuples
 * plus the discriminants. Same faithful-not-canonical and defensive-copy
 * contract as `serializeBinaryHeap`/`serializeKHeap`; the key order is never
 * captured.
 *
 * @throws {HeapInvalidInputError} With code `FOREIGN_STRUCTURE` when `queue`
 * was not produced by this package's priority-queue factories — including a
 * heap passed by mistake.
 */
export function serializePriorityQueueJson<K, V>(queue: PriorityQueue<K, V>): SerializedPriorityQueue<K, V> {
  const kind = queue.kind

  if (kind === 'binary-priority-queue-min' || kind === 'binary-priority-queue-max') {
    const { nodes } = readInternalState<PQEntry<K, V>>(queue)
    const entries = nodes.map(({ key, value }) => [key, value] as const)

    return { schemaVersion: SERIALIZED_SCHEMA_VERSION, kind, entries }
  }

  if (kind === 'k-priority-queue-min' || kind === 'k-priority-queue-max') {
    const { nodes } = readInternalState<PQEntry<K, V>>(queue)
    const entries = nodes.map(({ key, value }) => [key, value] as const)

    return { schemaVersion: SERIALIZED_SCHEMA_VERSION, kind, arity: queue.arity, entries }
  }

  throw new HeapInvalidInputError(
    'FOREIGN_STRUCTURE',
    'serializePriorityQueueJson accepts only priority queues produced by the @knotkit/heap factories',
  )
}

/**
 * Rebuild a priority queue from a {@link SerializedPriorityQueue}. O(n)
 * time: one validation pass plus one entry copy — the layout is adopted
 * exactly, never reheapified, and the value-to-index overlay is rebuilt in
 * a single sweep.
 *
 * Serialization is comparator-blind: pass the **base key order used at
 * construction** — the direction comes from the payload's `kind`. Round-trip
 * fidelity holds when the re-supplied order is semantically equivalent to
 * the original; a different order that happens to satisfy the payload's
 * layout is accepted, and the restored queue then follows the order
 * actually supplied. Comparator identity is the caller's responsibility —
 * a documented limitation, not a validated fact.
 *
 * Validation covers shape, kind, arity, per-entry `[key, value]` pair shape,
 * duplicate values (the overlay requires unique values), the full heap
 * invariant over keys under the direction-adjusted supplied order, and —
 * with `options` — every key and value; guards run before the order is
 * ever invoked.
 *
 * @param payload - A statically typed serialized priority queue, or decoded
 * `unknown` paired with runtime key and value validation.
 * @param keyOrder - The base key order the queue was constructed under.
 * @param options - Runtime decoding options for payloads whose key and
 * value types are not yet known.
 * @throws {HeapParseError} When the payload is malformed or fails
 * validation: not an object (`INVALID_SHAPE`), a missing or unsupported
 * schema version (`UNSUPPORTED_SCHEMA_VERSION`), an unknown or cross-family
 * `kind` (`UNKNOWN_KIND`), a missing or mistyped `entries` array
 * (`MISSING_ENTRIES`), an unsafe or missing k-ary `arity`
 * (`INVALID_ARITY`), an entry that is not a `[key, value]` pair
 * (`INVALID_SHAPE`, naming the index), a key or value failing its guard
 * (`INVALID_KEY`/`INVALID_VALUE`), a duplicate value (`DUPLICATE_VALUE`),
 * or a parent-child key pair violating the heap invariant
 * (`HEAP_INVARIANT_VIOLATION`, naming the offending entry index).
 */
export function deserializePriorityQueueJson<K, V>(
  payload: SerializedPriorityQueue<K, V>,
  keyOrder: Order<K>,
): PriorityQueue<K, V>
export function deserializePriorityQueueJson<K, V>(
  payload: unknown,
  keyOrder: Order<K>,
  options: DeserializePriorityQueueJsonOptions<K, V>,
): PriorityQueue<K, V>
export function deserializePriorityQueueJson(
  payload: unknown,
  keyOrder: Order<unknown>,
): PriorityQueue<unknown, unknown>
export function deserializePriorityQueueJson<K, V>(
  payload: unknown,
  keyOrder: Order<K>,
  options?: DeserializePriorityQueueJsonOptions<K, V>,
): PriorityQueue<K, V> {
  const layout = validatePriorityQueuePayload(payload)

  // Pair shape is structural, so it is validated even on the guard-less
  // path: JSON transport can smuggle in a non-pair entry the static type
  // cannot see, and destructuring it would silently mint undefined keys
  // or values.
  const pairs = layout.entries.map((entry, index) => {
    if (!Array.isArray(entry) || entry.length !== 2) {
      throw new HeapParseError('INVALID_SHAPE', `Serialized entry at entry index ${index} must be a [key, value] pair`)
    }

    return [entry[0], entry[1]] as readonly [unknown, unknown]
  })

  if (options !== undefined) {
    const { isKey, isValue } = options

    for (let index = 0; index < pairs.length; index += 1) {
      const [key, value] = pairs[index]

      if (!isKey(key)) {
        throw new HeapParseError('INVALID_KEY', `Serialized key at entry index ${index} failed validation`)
      }

      if (!isValue(value)) {
        throw new HeapParseError('INVALID_VALUE', `Serialized value at entry index ${index} failed validation`)
      }
    }
  }

  const typedPairs = pairs as readonly (readonly [K, V])[]

  // Duplicate values are rejected before restore: the value-to-index overlay
  // is rebuilt in one sweep under the assumption values are unique, so a
  // duplicate payload would corrupt it silently. `Set` compares by
  // SameValueZero — exactly the queue's own value identity.
  const seen = new Set<unknown>()

  for (let index = 0; index < typedPairs.length; index += 1) {
    const value = typedPairs[index][1]

    if (seen.has(value)) {
      throw new HeapParseError(
        'DUPLICATE_VALUE',
        `Serialized priority queue contains a duplicate value at entry index ${index}`,
      )
    }

    seen.add(value)
  }

  const keys = typedPairs.map(([key]) => key)
  const entries: PQEntry<K, V>[] = typedPairs.map(([key, value]) => ({ key, value }))

  switch (layout.kind) {
    case 'binary-priority-queue-min':
    case 'binary-priority-queue-max': {
      assertSerializedEntryInvariant(layout.kind, 2, keyOrder, keys)

      return restoreBinaryPriorityQueue(layout.kind, keyOrder, entries)
    }
    case 'k-priority-queue-min':
    case 'k-priority-queue-max': {
      assertSerializedEntryInvariant(layout.kind, layout.arity, keyOrder, keys)

      return restoreKPriorityQueue(layout.kind, layout.arity, keyOrder, entries)
    }
  }
}

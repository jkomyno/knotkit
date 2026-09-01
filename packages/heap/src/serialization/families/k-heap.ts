/*
 * Serialization for the k-ary heap family only (`kind` `'k-min'` /
 * `'k-max'`). See `../serialization.ts` for the family-blind
 * `serializeHeap`/`deserializeHeap` entrypoints this module is routed
 * through, and its header comment for the comparator-blind, faithful-not-
 * reheapified contract every serialization module in this package shares.
 */

import { assertElements } from '@knotkit/errors'
import { readInternalState } from '../../binary-heap'
import { HeapParseError } from '../../errors'
import { type KHeap, type KHeapKind, isKHeapKind, restoreKHeap } from '../../k-heap'
import type { Order } from '../../order'
import {
  SERIALIZED_SCHEMA_VERSION,
  asRecord,
  assertSerializedHeapInvariant,
  isSafeArity,
  requireArray,
  safeString,
} from './support'
import type { DeserializeHeapJsonOptions } from './support'

/**
 * A plain, inert snapshot of a k-ary heap, adding the layout's `arity`.
 * Restoring requires the same arity the heap was built with; it is validated
 * as a safe integer of at least 2 exactly like the factory argument.
 */
export interface SerializedKHeap<A> {
  /** Wire-schema version. */
  readonly schemaVersion: 1
  /** The storage layout and extraction direction to restore. */
  readonly kind: KHeapKind
  /** Children per node, as the factory fixed it. */
  readonly arity: number
  /** The internal node array, in exact internal heap order. */
  readonly nodes: readonly A[]
}

/** Validate the untyped shape of a k-ary heap payload: object, k-ary kind, safe arity, array `nodes`. */
function validateKHeapPayload(value: unknown): { kind: KHeapKind; arity: number; nodes: readonly unknown[] } {
  const candidate = asRecord(value, 'heap')
  const { kind } = candidate

  if (!isKHeapKind(kind)) {
    throw new HeapParseError('UNKNOWN_KIND', `Unknown heap kind: ${safeString(kind)}`)
  }

  const nodes = requireArray(candidate, 'nodes', kind, 'MISSING_NODES', 'heap')
  const { arity } = candidate

  if (!isSafeArity(arity)) {
    throw new HeapParseError(
      'INVALID_ARITY',
      `Serialized k-heap arity must be a safe integer >= 2, got ${safeString(arity)}`,
    )
  }

  return { kind, arity, nodes }
}

/**
 * Capture a {@link KHeap} as a {@link SerializedKHeap}. O(n) time and
 * space — a copy of the internal node array plus the discriminants,
 * nothing more. The nodes are copied defensively, so later mutation of
 * either the heap or the payload cannot reach the other.
 */
export function serializeKHeap<A>(heap: KHeap<A>): SerializedKHeap<A> {
  const { nodes } = readInternalState<A>(heap)

  return { schemaVersion: SERIALIZED_SCHEMA_VERSION, kind: heap.kind, arity: heap.arity, nodes: [...nodes] }
}

/**
 * Rebuild a {@link KHeap} from a {@link SerializedKHeap}. O(n) time: one
 * validation pass plus one array copy — the layout is adopted exactly,
 * never reheapified.
 *
 * @throws {HeapParseError} When the payload is malformed or fails
 * validation: not an object (`INVALID_SHAPE`), a missing or unsupported
 * schema version (`UNSUPPORTED_SCHEMA_VERSION`), a non-k-ary `kind`
 * (`UNKNOWN_KIND`), a missing or mistyped `nodes` array (`MISSING_NODES`),
 * an unsafe or missing `arity` (`INVALID_ARITY`), an element failing
 * `options.isElement` (`INVALID_ELEMENT`), or a parent-child pair violating
 * the heap invariant (`HEAP_INVARIANT_VIOLATION`, naming the offending
 * index).
 */
export function deserializeKHeap<A>(
  payload: unknown,
  order: Order<A>,
  options?: DeserializeHeapJsonOptions<A>,
): KHeap<A> {
  const { kind, arity, nodes } = validateKHeapPayload(payload)

  const elements = [...nodes] as A[]

  if (options !== undefined) {
    assertElements(
      elements,
      options.isElement,
      (invalidIndex) =>
        new HeapParseError('INVALID_ELEMENT', `Serialized node at index ${invalidIndex} failed validation`),
    )
  }

  assertSerializedHeapInvariant(kind, arity, order, elements)

  return restoreKHeap(kind, arity, order, elements)
}

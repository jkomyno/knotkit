/*
 * Serialization for the binary-heap family only (`kind` `'binary-min'` /
 * `'binary-max'`). See `../serialization.ts` for the family-blind
 * `serializeHeap`/`deserializeHeap` entrypoints this module is routed
 * through, and its header comment for the comparator-blind, faithful-not-
 * reheapified contract every serialization module in this package shares.
 */

import { assertElements } from '@knotkit/errors'
import {
  type BinaryHeap,
  type BinaryHeapKind,
  isBinaryHeapKind,
  readInternalState,
  restoreBinaryHeap,
} from '../../binary-heap'
import { HeapParseError } from '../../errors'
import type { Order } from '../../order'
import { SERIALIZED_SCHEMA_VERSION, asRecord, assertSerializedHeapInvariant, requireArray, safeString } from './support'
import type { DeserializeHeapJsonOptions } from './support'

export type { DeserializeHeapJsonOptions } from './support'

/**
 * A plain, inert snapshot of a binary heap. It holds no behavior and no
 * reference to the heap it came from, so it can be stored, compared,
 * structurally cloned, or sent through `postMessage`. It survives
 * `JSON.stringify` when the elements themselves do.
 */
export interface SerializedBinaryHeap<A> {
  /** Wire-schema version. */
  readonly schemaVersion: 1
  /** The storage layout and extraction direction to restore. */
  readonly kind: BinaryHeapKind
  /** The internal node array, in exact internal heap order. */
  readonly nodes: readonly A[]
}

/** Validate the untyped shape of a binary-heap payload: object, binary kind, array `nodes`. */
function validateBinaryHeapPayload(value: unknown): { kind: BinaryHeapKind; nodes: readonly unknown[] } {
  const candidate = asRecord(value, 'heap')
  const { kind } = candidate

  if (!isBinaryHeapKind(kind)) {
    throw new HeapParseError('UNKNOWN_KIND', `Unknown heap kind: ${safeString(kind)}`)
  }

  const nodes = requireArray(candidate, 'nodes', kind, 'MISSING_NODES', 'heap')

  return { kind, nodes }
}

/**
 * Capture a {@link BinaryHeap} as a {@link SerializedBinaryHeap}. O(n) time
 * and space — a copy of the internal node array plus the discriminant,
 * nothing more. The nodes are copied defensively, so later mutation of
 * either the heap or the payload cannot reach the other.
 */
export function serializeBinaryHeap<A>(heap: BinaryHeap<A>): SerializedBinaryHeap<A> {
  const { nodes } = readInternalState<A>(heap)

  return { schemaVersion: SERIALIZED_SCHEMA_VERSION, kind: heap.kind, nodes: [...nodes] }
}

/**
 * Rebuild a {@link BinaryHeap} from a {@link SerializedBinaryHeap}. O(n)
 * time: one validation pass plus one array copy — the layout is adopted
 * exactly, never reheapified.
 *
 * @throws {HeapParseError} When the payload is malformed or fails
 * validation: not an object (`INVALID_SHAPE`), a missing or unsupported
 * schema version (`UNSUPPORTED_SCHEMA_VERSION`), a non-binary `kind`
 * (`UNKNOWN_KIND`), a missing or mistyped `nodes` array (`MISSING_NODES`),
 * an element failing `options.isElement` (`INVALID_ELEMENT`), or a
 * parent-child pair violating the heap invariant
 * (`HEAP_INVARIANT_VIOLATION`, naming the offending index).
 */
export function deserializeBinaryHeap<A>(
  payload: unknown,
  order: Order<A>,
  options?: DeserializeHeapJsonOptions<A>,
): BinaryHeap<A> {
  const { kind, nodes } = validateBinaryHeapPayload(payload)

  // The copy is built from the payload array's iterator BEFORE any
  // element-level validation runs, and every later stage reads that same
  // copy: an exotic array-like (a Proxy, say) can make its iterator yield
  // different values than its index reads, and walking one view while
  // adopting the other would validate content that never gets restored.
  const elements = [...nodes] as A[]

  if (options !== undefined) {
    assertElements(
      elements,
      options.isElement,
      (invalidIndex) =>
        new HeapParseError('INVALID_ELEMENT', `Serialized node at index ${invalidIndex} failed validation`),
    )
  }

  assertSerializedHeapInvariant(kind, 2, order, elements)

  return restoreBinaryHeap(kind, order, elements)
}

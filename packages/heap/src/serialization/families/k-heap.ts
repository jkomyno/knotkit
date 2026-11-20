/*
 * Serialization for the k-ary heap family only (`kind` `'k-min'` /
 * `'k-max'`). See `../serialization.ts` for the family-blind
 * `serializeHeap`/`deserializeHeap` entrypoints this module is routed
 * through, and its header comment for the comparator-blind, faithful-not-
 * reheapified contract every serialization module in this package shares.
 */

import { type KHeap, type KHeapKind, restoreKHeap } from '../../k-heap'
import type { Order } from '../../order'
import { SERIALIZED_SCHEMA_VERSION, assertSerializedHeapInvariant, copyAndValidateNodes } from './support'
import type { DeserializeHeapJsonOptions } from './support'
import { captureHeap } from '../support'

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

/**
 * Capture a {@link KHeap} as a {@link SerializedKHeap}. O(n) time and
 * space — a copy of the internal node array plus the discriminants,
 * nothing more. The nodes are copied defensively, so later mutation of
 * either the heap or the payload cannot reach the other.
 */
export function serializeKHeap<A>(heap: KHeap<A>): SerializedKHeap<A> {
  const { nodes } = captureHeap<A>(heap, 'serializeHeapJson')

  return { schemaVersion: SERIALIZED_SCHEMA_VERSION, kind: heap.kind, arity: heap.arity, nodes }
}

/**
 * Rebuild a {@link KHeap} from the parsed `kind`, `arity`, and `nodes` of a
 * {@link SerializedKHeap}. O(n) time: one validation pass plus one array copy
 * — the layout is adopted exactly, never reheapified.
 *
 * @throws {HeapParseError} With `INVALID_ELEMENT` for an element failing
 * `options.isElement`, or `HEAP_INVARIANT_VIOLATION` for a parent-child pair
 * violating the heap invariant, naming the offending index.
 */
export function deserializeKHeap<A>(
  kind: KHeapKind,
  arity: number,
  nodes: readonly unknown[],
  order: Order<A>,
  options?: DeserializeHeapJsonOptions<A>,
): KHeap<A> {
  const elements = copyAndValidateNodes(nodes, options?.isElement)

  assertSerializedHeapInvariant(kind, arity, order, elements)

  return restoreKHeap(kind, arity, order, elements)
}

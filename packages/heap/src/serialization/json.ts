/*
 * Serialization here is **comparator-blind by contract**: functions do not
 * serialize, so a payload carries the raw storage layout — `kind`, `arity`
 * where applicable, and the internal node or entry array in exact internal
 * order — and restore requires the caller to re-supply the base order used
 * at construction. This deliberately diverges from
 * `@knotkit/snapshot-set`, whose decoder needs no comparable callback: a
 * set's equality is SameValueZero baked into `Map`, while a heap's order is
 * caller behavior, not data.
 *
 * Restore is **faithful, never reheapified**: the validated array is adopted
 * as-is, so a round trip preserves the exact layout (and therefore the exact
 * extraction sequence) rather than any equivalent heap. Validation is the
 * opposite of trusting: shape, kind, arity, guards, duplicate values, and
 * the full heap invariant under the direction-adjusted supplied order are
 * all checked before anything is adopted.
 *
 * This module is the family-blind entrypoint: `serializeHeapJson`/
 * `deserializeHeapJson` accept either heap layout and route to the
 * implementation-specific module — `./serialization/binary-heap.ts` or
 * `./serialization/k-heap.ts` — by `kind`. Priority queues are one family
 * regardless of layout (mirroring `./priority-queue.ts`'s own binary+k-ary
 * split by discriminant, not by module), so `serializePriorityQueueJson`/
 * `deserializePriorityQueueJson` are re-exported directly from
 * `./serialization/priority-queue.ts`.
 */

import { HeapInvalidInputError, HeapParseError } from '../errors'
import type { Heap } from '../k-heap'
import type { Order } from '../order'
import {
  type DeserializeHeapJsonOptions,
  type SerializedBinaryHeap,
  deserializeBinaryHeap,
  serializeBinaryHeap,
} from './families/binary-heap'
import { type SerializedKHeap, deserializeKHeap, serializeKHeap } from './families/k-heap'
import { asRecord, safeString } from './families/support'

export type { DeserializeHeapJsonOptions, SerializedBinaryHeap } from './families/binary-heap'
export type { SerializedKHeap } from './families/k-heap'
export type {
  DeserializePriorityQueueJsonOptions,
  SerializedBinaryPriorityQueue,
  SerializedKPriorityQueue,
  SerializedPriorityQueue,
} from './families/priority-queue'
export { deserializePriorityQueueJson, serializePriorityQueueJson } from './families/priority-queue'

/** Any serialized heap this package produces: binary or k-ary, min or max. */
export type SerializedHeap<A> = SerializedBinaryHeap<A> | SerializedKHeap<A>

/**
 * Capture a heap as a {@link SerializedHeap}. O(n) time and space — a copy
 * of the internal node array plus the discriminants, nothing more.
 *
 * The snapshot is faithful, not canonical: it records the exact internal
 * layout, never the order function (functions do not serialize — restoring
 * re-supplies it, see {@link deserializeHeapJson}), and never a reheapified
 * equivalent. The nodes are copied defensively, so later mutation of either
 * the heap or the payload cannot reach the other.
 *
 * @throws {HeapInvalidInputError} With code `FOREIGN_STRUCTURE` when `heap`
 * was not produced by this package's heap factories — including a priority
 * queue passed by mistake, which carries the package's state bridge but not
 * a heap `kind`.
 */
export function serializeHeapJson<A>(heap: Heap<A>): SerializedHeap<A> {
  const kind = heap.kind

  if (kind === 'binary-min' || kind === 'binary-max') {
    return serializeBinaryHeap(heap)
  }

  if (kind === 'k-min' || kind === 'k-max') {
    return serializeKHeap(heap)
  }

  throw new HeapInvalidInputError(
    'FOREIGN_STRUCTURE',
    'serializeHeapJson accepts only heaps produced by the @knotkit/heap factories',
  )
}

/**
 * Rebuild a heap from a {@link SerializedHeap}. O(n) time: one validation
 * pass plus one array copy — the layout is adopted exactly, never
 * reheapified, so a restored heap drains in the same sequence as the
 * original.
 *
 * Serialization is comparator-blind: the payload carries no order, so
 * restore re-supplies the **base order used at construction** — the
 * direction comes from the payload's `kind`, not from reversing the order.
 * Round-trip fidelity holds when the re-supplied order is semantically
 * equivalent to the original; a *different* order that happens to satisfy
 * the payload's layout is accepted, and the restored heap then follows the
 * order actually supplied. Comparator identity is the caller's
 * responsibility in their envelope — a documented limitation, not a
 * validated fact.
 *
 * Validation covers shape, kind, arity, the full heap invariant under the
 * direction-adjusted supplied order, and — with `options` — every element;
 * guards run before the order is ever invoked.
 *
 * @param payload - A statically typed serialized heap, or decoded `unknown`
 * paired with runtime element validation.
 * @param order - The base order the heap was constructed under.
 * @param options - Runtime decoding options for payloads whose element
 * type is not yet known.
 * @throws {HeapParseError} When the payload is malformed or fails
 * validation: not an object (`INVALID_SHAPE`), a missing or unsupported
 * schema version (`UNSUPPORTED_SCHEMA_VERSION`), an unknown or cross-family
 * `kind` (`UNKNOWN_KIND`), a missing or mistyped `nodes` array
 * (`MISSING_NODES`), an unsafe or missing k-ary `arity` (`INVALID_ARITY`),
 * an element failing `options.isElement` (`INVALID_ELEMENT`), or a
 * parent-child pair violating the heap invariant
 * (`HEAP_INVARIANT_VIOLATION`, naming the offending index).
 */
export function deserializeHeapJson<A>(payload: SerializedHeap<A>, order: Order<A>): Heap<A>
export function deserializeHeapJson<A>(
  payload: unknown,
  order: Order<A>,
  options: DeserializeHeapJsonOptions<A>,
): Heap<A>
export function deserializeHeapJson(payload: unknown, order: Order<unknown>): Heap<unknown>
export function deserializeHeapJson<A>(
  payload: unknown,
  order: Order<A>,
  options?: DeserializeHeapJsonOptions<A>,
): Heap<A> {
  // Valid family payloads are routed by a non-invoking field read, then the
  // selected family validates the complete shape exactly once.
  if (typeof payload === 'object' && payload !== null && !(payload instanceof Uint8Array)) {
    const kind = (payload as Record<string, unknown>).kind

    if (kind === 'binary-min' || kind === 'binary-max') {
      return deserializeBinaryHeap(payload, order, options)
    }

    if (kind === 'k-min' || kind === 'k-max') {
      return deserializeKHeap(payload, order, options)
    }
  }

  const { kind } = asRecord(payload, 'heap')

  throw new HeapParseError('UNKNOWN_KIND', `Unknown heap kind: ${safeString(kind)}`)
}

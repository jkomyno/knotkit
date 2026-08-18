/*
 * Serialization here is **comparator-blind by contract**: functions do not
 * serialize, so a payload carries the raw storage layout — `kind`, `arity`
 * where applicable, and the internal node or entry array in exact internal
 * order — and restore requires the caller to re-supply the base order used
 * at construction. This deliberately diverges from `@knotkit/set`, whose
 * `deserialize` needs nothing: a set's equality is SameValueZero baked into
 * `Map`, while a heap's order is caller behavior, not data.
 *
 * Restore is **faithful, never reheapified**: the validated array is adopted
 * as-is, so a round trip preserves the exact layout (and therefore the exact
 * extraction sequence) rather than any equivalent heap. Validation is the
 * opposite of trusting: shape, kind, arity, guards, duplicate values, and
 * the full heap invariant under the direction-adjusted supplied order are
 * all checked before anything is adopted.
 */

import { assertElements } from '@knotkit/errors'
import { HeapInvalidInputError, HeapParseError } from './errors'
import { type BinaryHeapKind, readInternalState, restoreBinaryHeap } from './binary-heap'
import { type Heap, type KHeapKind, restoreKHeap } from './k-heap'
import { isSafeArity as isSafeArityOf } from './internal/heap-kernel'
import type { Order } from './order'
import {
  type PQEntry,
  type BinaryPriorityQueueKind,
  type KPriorityQueueKind,
  type PriorityQueue,
  restoreBinaryPriorityQueue,
  restoreKPriorityQueue,
} from './priority-queue'

/**
 * A plain, inert snapshot of a binary heap. It holds no behavior and no
 * reference to the heap it came from, so it can be stored, compared,
 * structurally cloned, or sent through `postMessage`. It survives
 * `JSON.stringify` when the elements themselves do.
 */
export interface SerializedBinaryHeap<A> {
  /** The storage layout and extraction direction to restore. */
  readonly kind: BinaryHeapKind
  /** The internal node array, in exact internal heap order. */
  readonly nodes: readonly A[]
}

/**
 * A plain, inert snapshot of a k-ary heap, adding the layout's `arity`.
 * Restoring requires the same arity the heap was built with; it is validated
 * as a safe integer of at least 2 exactly like the factory argument.
 */
export interface SerializedKHeap<A> {
  /** The storage layout and extraction direction to restore. */
  readonly kind: KHeapKind
  /** Children per node, as the factory fixed it. */
  readonly arity: number
  /** The internal node array, in exact internal heap order. */
  readonly nodes: readonly A[]
}

/** Any serialized heap this package produces: binary or k-ary, min or max. */
export type SerializedHeap<A> = SerializedBinaryHeap<A> | SerializedKHeap<A>

/**
 * A plain, inert snapshot of a binary priority queue: the internal entry
 * array as `[key, value]` tuples, in exact internal heap order. Values are
 * unique across the array; duplicate keys are as legal as on a live queue.
 */
export interface SerializedBinaryPriorityQueue<K, V> {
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
  /** The storage layout and extraction direction to restore. */
  readonly kind: KPriorityQueueKind
  /** Children per node, as the factory fixed it. */
  readonly arity: number
  /** The internal entries as `[key, value]` tuples, in exact internal heap order. */
  readonly entries: readonly (readonly [K, V])[]
}

/** Any serialized priority queue this package produces: binary or k-ary, min or max. */
export type SerializedPriorityQueue<K, V> = SerializedBinaryPriorityQueue<K, V> | SerializedKPriorityQueue<K, V>

/** Runtime decoding options for heap payloads whose element type is not yet known. */
export interface DeserializeHeapOptions<A> {
  /** Prove the type of every decoded element. */
  readonly isElement: (value: unknown) => value is A
}

/** Runtime decoding options for priority-queue payloads whose key and value types are not yet known. */
export interface DeserializePriorityQueueOptions<K, V> {
  /** Prove the type of every decoded key. */
  readonly isKey: (value: unknown) => value is K
  /** Prove the type of every decoded value. */
  readonly isValue: (value: unknown) => value is V
}

/**
 * The validated heap payload: kind narrowed to the heap family, arity
 * present exactly when the kind is k-ary, nodes still untyped. What the
 * element guards (and the trust-the-static-type path) turn into `A`s.
 */
type HeapLayout =
  | { readonly kind: 'binary-min' | 'binary-max'; readonly nodes: readonly unknown[] }
  | { readonly kind: 'k-min' | 'k-max'; readonly arity: number; readonly nodes: readonly unknown[] }

/**
 * The validated priority-queue payload: kind narrowed to the priority-queue
 * family, arity present exactly when the kind is k-ary, entries still
 * untyped pairs.
 */
type PriorityQueueLayout =
  | { readonly kind: BinaryPriorityQueueKind; readonly entries: readonly unknown[] }
  | { readonly kind: KPriorityQueueKind; readonly arity: number; readonly entries: readonly unknown[] }

/** Reject a payload that is not an object, with the family named in the message. */
function requireObject(value: unknown, family: string): void {
  if (typeof value !== 'object' || value === null) {
    throw new HeapParseError('INVALID_SHAPE', `A serialized ${family} must be an object`)
  }
}

/**
 * Stringify a payload-derived value for an error message without letting
 * its `toString`/`Symbol.toPrimitive` throw: a hostile payload can define
 * either, and an unguarded `String(x)` would escape the validation path as
 * a raw `TypeError` instead of the coded {@link HeapParseError} the caller
 * is catching. Falls back to a type-descriptive literal when
 * stringification fails, so the message still says something was rejected.
 */
function safeString(value: unknown): string {
  try {
    return String(value)
  } catch {
    return '[unstringifiable]'
  }
}

/**
 * Whether a serialized arity is usable: a safe integer of at least 2.
 * Delegates to the kernel predicate the live factories use, so the parse-
 * time rule can never drift from the factory-time one.
 */
function isSafeArity(value: unknown): value is number {
  return typeof value === 'number' && isSafeArityOf(value)
}

/**
 * Whether `kind` extracts the minimum first — the four `-min` discriminants
 * across both families. The serialized walk treats a `-max` kind as the
 * mirror: every parent must compare *at least* its child, not at most.
 */
function isMinKind(kind: string): boolean {
  return kind === 'binary-min' || kind === 'k-min' || kind === 'pq-binary-min' || kind === 'pq-k-min'
}

/**
 * Validate the untyped shape of a heap payload: object, heap-family kind,
 * array `nodes`, and — for the k-ary kinds only — a safe arity. Unknown
 * extra fields (an `arity` on a binary payload, say) are ignored, matching
 * `@knotkit/set`'s leniency about unrecognized fields.
 */
function validateHeapPayload(value: unknown): HeapLayout {
  requireObject(value, 'heap')

  const candidate = value as Record<string, unknown>
  const { kind } = candidate

  // Kind is checked before any field: a payload of the other family (a
  // priority-queue kind here, a heap kind below) is UNKNOWN_KIND, not a
  // missing-nodes complaint about a field that family never carries.
  if (kind === 'binary-min' || kind === 'binary-max') {
    const { nodes } = candidate

    if (!Array.isArray(nodes)) {
      throw new HeapParseError('MISSING_NODES', `A serialized heap of kind ${kind} must carry a nodes array`)
    }

    return { kind, nodes }
  }

  if (kind === 'k-min' || kind === 'k-max') {
    const { nodes } = candidate

    if (!Array.isArray(nodes)) {
      throw new HeapParseError('MISSING_NODES', `A serialized heap of kind ${kind} must carry a nodes array`)
    }

    const { arity } = candidate

    if (!isSafeArity(arity)) {
      throw new HeapParseError(
        'INVALID_ARITY',
        `Serialized k-heap arity must be a safe integer >= 2, got ${safeString(arity)}`,
      )
    }

    return { kind, arity, nodes }
  }

  throw new HeapParseError('UNKNOWN_KIND', `Unknown heap kind: ${safeString(kind)}`)
}

/**
 * Validate the untyped shape of a priority-queue payload: object,
 * priority-queue-family kind, array `entries`, and — for the k-ary kinds
 * only — a safe arity. Extra fields are ignored.
 */
function validatePriorityQueuePayload(value: unknown): PriorityQueueLayout {
  requireObject(value, 'priority queue')

  const candidate = value as Record<string, unknown>
  const { kind } = candidate

  // Kind before fields, mirroring the heap validator's ordering.
  if (kind === 'pq-binary-min' || kind === 'pq-binary-max') {
    const { entries } = candidate

    if (!Array.isArray(entries)) {
      throw new HeapParseError(
        'MISSING_ENTRIES',
        `A serialized priority queue of kind ${kind} must carry an entries array`,
      )
    }

    return { kind, entries }
  }

  if (kind === 'pq-k-min' || kind === 'pq-k-max') {
    const { entries } = candidate

    if (!Array.isArray(entries)) {
      throw new HeapParseError(
        'MISSING_ENTRIES',
        `A serialized priority queue of kind ${kind} must carry an entries array`,
      )
    }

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
 * Walk every parent-child pair of `nodes` under `order`, in the direction
 * `kind` fixes, and reject the first violation by naming the child's index.
 * O(n) comparisons: every non-root node has exactly one parent, so one pass
 * over child indices 1..n-1 covers the whole tree for any arity. A k-ary
 * layout is walked with k-ary parent arithmetic (`Math.floor((i - 1) / k)`),
 * a binary layout with k = 2 — the same formula.
 *
 * This is the first place the supplied order is invoked; every guard and
 * shape check runs before it.
 */
function assertSerializedHeapInvariant<A>(
  kind: HeapLayout['kind'],
  arity: number,
  order: Order<A>,
  nodes: readonly A[],
): void {
  const violationSign = isMinKind(kind) ? 1 : -1

  for (let child = 1; child < nodes.length; child += 1) {
    const parent = nodes[Math.floor((child - 1) / arity)]
    const comparison = order(parent, nodes[child])

    if (comparison === violationSign) {
      throw new HeapParseError(
        'HEAP_INVARIANT_VIOLATION',
        `Serialized heap invariant violated at node index ${child}: parent ${safeString(parent)} vs child ${safeString(nodes[child])} under the supplied order`,
      )
    }
  }
}

/**
 * The same walk over a priority-queue payload's keys: every parent key must
 * compare correctly against every child key under the direction `kind`
 * fixes. The message names entry indices, since keys are what the walk
 * reads.
 */
function assertSerializedEntryInvariant<K>(
  kind: PriorityQueueLayout['kind'],
  arity: number,
  keyOrder: Order<K>,
  keys: readonly K[],
): void {
  const violationSign = isMinKind(kind) ? 1 : -1

  for (let child = 1; child < keys.length; child += 1) {
    const parent = keys[Math.floor((child - 1) / arity)]
    const comparison = keyOrder(parent, keys[child])

    if (comparison === violationSign) {
      throw new HeapParseError(
        'HEAP_INVARIANT_VIOLATION',
        `Serialized priority-queue invariant violated at entry index ${child}: key ${safeString(parent)} vs key ${safeString(keys[child])} under the supplied key order`,
      )
    }
  }
}

/**
 * Capture a heap as a {@link SerializedHeap}. O(n) time and space — a copy
 * of the internal node array plus the discriminants, nothing more.
 *
 * The snapshot is faithful, not canonical: it records the exact internal
 * layout, never the order function (functions do not serialize — restoring
 * re-supplies it, see {@link deserializeHeap}), and never a reheapified
 * equivalent. The nodes are copied defensively, so later mutation of either
 * the heap or the payload cannot reach the other.
 *
 * @throws {HeapInvalidInputError} With code `FOREIGN_STRUCTURE` when `heap`
 * was not produced by this package's heap factories — including a priority
 * queue passed by mistake, which carries the package's state bridge but not
 * a heap `kind`.
 */
export function serializeHeap<A>(heap: Heap<A>): SerializedHeap<A> {
  const kind = heap.kind

  if (kind === 'binary-min' || kind === 'binary-max') {
    const { nodes } = readInternalState<A>(heap)

    return { kind, nodes: [...nodes] }
  }

  if (kind === 'k-min' || kind === 'k-max') {
    const { nodes } = readInternalState<A>(heap)

    return { kind, arity: heap.arity, nodes: [...nodes] }
  }

  throw new HeapInvalidInputError(
    'FOREIGN_STRUCTURE',
    'serializeHeap accepts only heaps produced by the @knotkit/heap factories',
  )
}

/**
 * Capture a priority queue as a {@link SerializedPriorityQueue}. O(n) time
 * and space — the internal entries copied to fresh `[key, value]` tuples
 * plus the discriminants. Same faithful-not-canonical and defensive-copy
 * contract as {@link serializeHeap}; the key order is never captured.
 *
 * @throws {HeapInvalidInputError} With code `FOREIGN_STRUCTURE` when `queue`
 * was not produced by this package's priority-queue factories — including a
 * heap passed by mistake.
 */
export function serializePriorityQueue<K, V>(queue: PriorityQueue<K, V>): SerializedPriorityQueue<K, V> {
  const kind = queue.kind

  if (kind === 'pq-binary-min' || kind === 'pq-binary-max') {
    const { nodes } = readInternalState<PQEntry<K, V>>(queue)
    const entries = nodes.map(({ key, value }) => [key, value] as const)

    return { kind, entries }
  }

  if (kind === 'pq-k-min' || kind === 'pq-k-max') {
    const { nodes } = readInternalState<PQEntry<K, V>>(queue)
    const entries = nodes.map(({ key, value }) => [key, value] as const)

    return { kind, arity: queue.arity, entries }
  }

  throw new HeapInvalidInputError(
    'FOREIGN_STRUCTURE',
    'serializePriorityQueue accepts only priority queues produced by the @knotkit/heap factories',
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
 * @param payload - The serialized heap, statically typed or decoded as
 * `unknown`. The element type is inferred from `order`.
 * @param order - The base order the heap was constructed under.
 * @param options - Runtime decoding options for payloads whose element
 * type is not yet known.
 * @throws {HeapParseError} When the payload is malformed or fails
 * validation: not an object (`INVALID_SHAPE`), an unknown or cross-family
 * `kind` (`UNKNOWN_KIND`), a missing or mistyped `nodes` array
 * (`MISSING_NODES`), an unsafe or missing k-ary `arity` (`INVALID_ARITY`),
 * an element failing `options.isElement` (`INVALID_ELEMENT`), or a
 * parent-child pair violating the heap invariant
 * (`HEAP_INVARIANT_VIOLATION`, naming the offending index).
 */
export function deserializeHeap<A>(payload: unknown, order: Order<A>, options: DeserializeHeapOptions<A>): Heap<A>
export function deserializeHeap<A>(payload: unknown, order: Order<A>): Heap<A>
export function deserializeHeap<A>(payload: unknown, order: Order<A>, options?: DeserializeHeapOptions<A>): Heap<A>
export function deserializeHeap<A>(payload: unknown, order: Order<A>, options?: DeserializeHeapOptions<A>): Heap<A> {
  const layout = validateHeapPayload(payload)
  const { nodes } = layout

  // The copy is built from the payload array's iterator BEFORE any
  // element-level validation runs, and every later stage — the element
  // guards, the invariant walk, and restore — reads that same copy. An
  // exotic array-like (a Proxy, say) can make its iterator yield different
  // values than its index reads; walking one view and adopting the other
  // would validate content that never gets restored. One copy closes that
  // window by construction and matches {@link deserializePriorityQueue}'s
  // snapshot-then-walk ordering. The caller keeps owning the payload they
  // handed us; the heap keeps owning its storage.
  //
  // Without guards the element type is the static claim carried by `order`
  // — the same trust split as `@knotkit/set`'s `deserialize`. Shape, kind,
  // arity, and the invariant are still validated.
  const elements = [...nodes] as A[]

  if (options !== undefined) {
    assertElements(
      elements,
      options.isElement,
      (invalidIndex) =>
        new HeapParseError('INVALID_ELEMENT', `Serialized node at index ${invalidIndex} failed validation`),
    )
  }

  switch (layout.kind) {
    case 'binary-min':
    case 'binary-max': {
      assertSerializedHeapInvariant(layout.kind, 2, order, elements)

      return restoreBinaryHeap(layout.kind, order, elements)
    }
    case 'k-min':
    case 'k-max': {
      assertSerializedHeapInvariant(layout.kind, layout.arity, order, elements)

      return restoreKHeap(layout.kind, layout.arity, order, elements)
    }
  }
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
 * @param payload - The serialized priority queue, statically typed or
 * decoded as `unknown`. `K` is inferred from `keyOrder`; without options,
 * `V` is `unknown`.
 * @param keyOrder - The base key order the queue was constructed under.
 * @param options - Runtime decoding options for payloads whose key and
 * value types are not yet known.
 * @throws {HeapParseError} When the payload is malformed or fails
 * validation: not an object (`INVALID_SHAPE`), an unknown or cross-family
 * `kind` (`UNKNOWN_KIND`), a missing or mistyped `entries` array
 * (`MISSING_ENTRIES`), an unsafe or missing k-ary `arity`
 * (`INVALID_ARITY`), an entry that is not a `[key, value]` pair
 * (`INVALID_SHAPE`, naming the index), a key or value failing its guard
 * (`INVALID_KEY`/`INVALID_VALUE`), a duplicate value (`DUPLICATE_VALUE`),
 * or a parent-child key pair violating the heap invariant
 * (`HEAP_INVARIANT_VIOLATION`, naming the offending entry index).
 */
export function deserializePriorityQueue<K, V>(
  payload: unknown,
  keyOrder: Order<K>,
  options: DeserializePriorityQueueOptions<K, V>,
): PriorityQueue<K, V>
export function deserializePriorityQueue<K, V>(payload: unknown, keyOrder: Order<K>): PriorityQueue<K, V>
export function deserializePriorityQueue<K, V>(
  payload: unknown,
  keyOrder: Order<K>,
  options?: DeserializePriorityQueueOptions<K, V>,
): PriorityQueue<K, V>
export function deserializePriorityQueue<K, V>(
  payload: unknown,
  keyOrder: Order<K>,
  options?: DeserializePriorityQueueOptions<K, V>,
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
    case 'pq-binary-min':
    case 'pq-binary-max': {
      assertSerializedEntryInvariant(layout.kind, 2, keyOrder, keys)

      return restoreBinaryPriorityQueue(layout.kind, keyOrder, entries)
    }
    case 'pq-k-min':
    case 'pq-k-max': {
      assertSerializedEntryInvariant(layout.kind, layout.arity, keyOrder, keys)

      return restoreKPriorityQueue(layout.kind, layout.arity, keyOrder, entries)
    }
  }
}

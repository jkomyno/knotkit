/*
 * Shared, family-agnostic helpers used by all three serialization modules
 * (./binary-heap.ts, ./k-heap.ts, ./priority-queue.ts): safe stringification
 * and the direction-aware invariant walks both heap and priority-queue
 * payloads share. Payload parsing lives in ./payload.ts.
 */

import { safeString } from 'knotkit/errors'
import { HeapParseError } from '../../errors'
import type { Order } from '../../order'

export const SERIALIZED_SCHEMA_VERSION = 1

/** Maximum staged node count or allocated dense domain in a heap decoder. */
export const HEAP_MAX_DECODE_ELEMENTS = 1_000_000

/** Runtime decoding options for heap payloads whose element type is not yet known. */
export interface DeserializeHeapJsonOptions<A> {
  /** Prove the type of every decoded element. */
  readonly isElement: (value: unknown) => value is A
}

/** Allocate fixed-length packed output that the caller fills by index. */
export function preallocateArray<T>(length: number): T[] {
  // oxlint-disable-next-line unicorn/no-new-array
  return new Array<T>(length)
}

/** Copy the iterator view that the JSON contract validates and adopts. */
export function copyAndValidateNodes<A>(nodes: readonly unknown[], isElement?: (value: unknown) => value is A): A[] {
  if (nodes[Symbol.iterator] !== Array.prototype[Symbol.iterator]) {
    const copied: A[] = []

    let index = 0

    for (const element of nodes) {
      if (isElement !== undefined && !isElement(element)) {
        throw new HeapParseError('INVALID_ELEMENT', `Serialized node at index ${index} failed validation`)
      }

      copied.push(element as A)
      index += 1
    }

    return copied
  }

  const copied = preallocateArray<A>(nodes.length)

  for (let index = 0; index < nodes.length; index += 1) {
    const element = nodes[index]

    if (isElement !== undefined && !isElement(element)) {
      throw new HeapParseError('INVALID_ELEMENT', `Serialized node at index ${index} failed validation`)
    }

    copied[index] = element as A
  }

  return copied
}

/**
 * Stringify a payload-derived value for an error message without letting
 * its `toString`/`Symbol.toPrimitive` throw: a hostile payload can define
 * either, and an unguarded `String(x)` would escape the validation path as
 * a raw `TypeError` instead of the coded {@link HeapParseError} the caller
 * is catching. Falls back to a type-descriptive literal when
 * stringification fails, so the message still says something was rejected.
 */
export { safeString }

/**
 * Whether `kind` extracts the minimum first — the four `-min` discriminants
 * across both families. The serialized walk treats a `-max` kind as the
 * mirror: every parent must compare *at least* its child, not at most.
 */
export function isMinKind(kind: string): boolean {
  return (
    kind === 'binary-min' ||
    kind === 'k-min' ||
    kind === 'binary-priority-queue-min' ||
    kind === 'k-priority-queue-min' ||
    kind === 'dense-integer-priority-queue-min'
  )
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
export function assertSerializedHeapInvariant<A>(
  kind: string,
  arity: number,
  order: Order<A>,
  nodes: readonly A[],
): void {
  const violationSign = isMinKind(kind) ? 1 : -1

  for (let child = 1; child < nodes.length; child += 1) {
    const parent = nodes[Math.floor((child - 1) / arity)]
    const comparison = order(parent, nodes[child])

    if (comparison * violationSign > 0) {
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
export function assertSerializedEntryInvariant<K>(
  kind: string,
  arity: number,
  keyOrder: Order<K>,
  keys: readonly K[],
): void {
  const violationSign = isMinKind(kind) ? 1 : -1

  for (let child = 1; child < keys.length; child += 1) {
    const parent = keys[Math.floor((child - 1) / arity)]
    const comparison = keyOrder(parent, keys[child])

    if (comparison * violationSign > 0) {
      throw new HeapParseError(
        'HEAP_INVARIANT_VIOLATION',
        `Serialized priority-queue invariant violated at entry index ${child}: key ${safeString(parent)} vs key ${safeString(keys[child])} under the supplied key order`,
      )
    }
  }
}

/** Validate priority-queue entry objects without materializing a parallel key array. */
export function assertSerializedPriorityQueueInvariant<K>(
  kind: string,
  arity: number,
  keyOrder: Order<K>,
  entries: readonly { readonly key: K }[],
): void {
  const violationSign = isMinKind(kind) ? 1 : -1

  for (let child = 1; child < entries.length; child += 1) {
    const parent = entries[Math.floor((child - 1) / arity)].key
    const key = entries[child].key
    const comparison = keyOrder(parent, key)

    if (comparison * violationSign > 0) {
      throw new HeapParseError(
        'HEAP_INVARIANT_VIOLATION',
        `Serialized priority-queue invariant violated at entry index ${child}: key ${safeString(parent)} vs key ${safeString(key)} under the supplied key order`,
      )
    }
  }
}

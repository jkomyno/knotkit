/*
 * Ring layout, drawn for a deque holding [a, b, c, d] in storage of length 8
 * after two pops at the front and a wrap at the back:
 *
 *   index:  0    1    2    3    4    5    6    7
 *   slot:   c    d    .    .    .    .    a    b
 *                               head ---^
 *
 * The element at offset i from the front lives at (head + i) & mask, where
 * mask is storage.length - 1. Storage length is always a power of two, so the
 * wrap is one AND rather than a modulo. A full ring doubles and unwraps into
 * the new storage, with the front at index 0.
 */

import type { Deque, DequeKind, DequeOptions } from '../deque'
import { DEQUE_MAX_CAPACITY } from '../deque'
import { failEmpty, failMaxCapacity, failModified, resolveCapacity, resolveIndex } from './validation'

/** Indexed storage a ring can wrap over: a plain array or a typed array. */
export interface RingStorage<A> {
  [index: number]: A | undefined
  readonly length: number
}

/** What distinguishes one deque layout from another; everything else is shared. */
export interface DequeLayout<A> {
  readonly kind: DequeKind
  /** Allocate storage of `length` slots, a power of two. */
  readonly allocate: (length: number) => RingStorage<A>
  /** Return the value if the layout can store it; throw `INVALID_VALUE` otherwise. */
  readonly assertValue: (value: A) => A
  /** Whether a vacated slot must be overwritten so the element it held can be collected. */
  readonly releasesSlots: boolean
}

/** Storage a deque starts with, or returns to on `clear`, unless its capacity is smaller. */
const INITIAL_STORAGE = 8

/** The smallest power of two at least `n`, for `1 <= n <= 2 ** 30`. */
function storageLengthFor(n: number): number {
  let length = 1
  while (length < n) length *= 2
  return length
}

/**
 * Build a {@link Deque} over `layout`'s storage.
 *
 * `maxCapacity` is the most elements the ring may grow to; it defaults to
 * {@link DEQUE_MAX_CAPACITY} and must be a power of two. Every layout factory
 * passes the default.
 */
export function createDeque<A>(
  layout: DequeLayout<A>,
  options: DequeOptions<A>,
  maxCapacity: number = DEQUE_MAX_CAPACITY,
): Deque<A> {
  const { kind, allocate, assertValue, releasesSlots } = layout
  const capacity = resolveCapacity(options.capacity)
  const resetLength = Math.min(INITIAL_STORAGE, storageLengthFor(Math.min(capacity, maxCapacity)))

  let storage = allocate(resetLength)
  let mask = resetLength - 1
  let head = 0
  let size = 0
  // Bumped by every mutation; an iterator compares it on each step.
  let modifications = 0

  /** Double the storage, unwrapping the ring so the front lands at index 0. */
  function grow(): void {
    const length = storage.length * 2
    if (length > maxCapacity) failMaxCapacity()

    let next: RingStorage<A>
    try {
      next = allocate(length)
    } catch {
      return failMaxCapacity()
    }

    for (let offset = 0; offset < size; offset += 1) {
      next[offset] = storage[(head + offset) & mask]
    }

    storage = next
    mask = length - 1
    head = 0
  }

  function removeFront(): A {
    const value = storage[head] as A
    if (releasesSlots) storage[head] = undefined
    head = (head + 1) & mask
    size -= 1
    modifications += 1
    return value
  }

  function removeBack(): A {
    const slot = (head + size - 1) & mask
    const value = storage[slot] as A
    if (releasesSlots) storage[slot] = undefined
    size -= 1
    modifications += 1
    return value
  }

  function pushBack(value: A): A | undefined {
    assertValue(value)
    const evicted = size === capacity ? removeFront() : undefined
    if (size === storage.length) grow()
    storage[(head + size) & mask] = value
    size += 1
    modifications += 1
    return evicted
  }

  function pushFront(value: A): A | undefined {
    assertValue(value)
    const evicted = size === capacity ? removeBack() : undefined
    if (size === storage.length) grow()
    head = (head - 1) & mask
    storage[head] = value
    size += 1
    modifications += 1
    return evicted
  }

  function* walk(expected: number): Generator<A, undefined, undefined> {
    for (let offset = 0; ; offset += 1) {
      if (modifications !== expected) failModified()
      if (offset >= size) return undefined
      yield storage[(head + offset) & mask] as A
    }
  }

  // Not a generator itself: the modification count is read when the iterator
  // is created, not when its first step runs.
  const values = (): IterableIterator<A> => walk(modifications)

  for (const item of options.items ?? []) {
    pushBack(item)
  }

  return Object.freeze({
    kind,
    get size() {
      return size
    },
    capacity,
    pushBack,
    pushFront,
    popBack: () => (size === 0 ? failEmpty('popBack') : removeBack()),
    popFront: () => (size === 0 ? failEmpty('popFront') : removeFront()),
    peekBack: () => (size === 0 ? failEmpty('peekBack') : (storage[(head + size - 1) & mask] as A)),
    peekFront: () => (size === 0 ? failEmpty('peekFront') : (storage[head] as A)),
    at: (index: number) => storage[(head + resolveIndex(index, size)) & mask] as A,
    clear: () => {
      storage = allocate(resetLength)
      mask = resetLength - 1
      head = 0
      size = 0
      modifications += 1
    },
    values,
    [Symbol.iterator]: values,
  })
}

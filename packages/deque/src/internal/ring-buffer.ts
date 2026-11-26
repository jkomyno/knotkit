/*
 * Ring layout, drawn for a deque holding [a, b, c, d] in storage of length 8
 * after pushBack(c), pushBack(d), pushFront(b), pushFront(a). Each pushFront
 * moves head back one slot, wrapping from index 0 to index 7:
 *
 *   index:  0    1    2    3    4    5    6    7
 *   slot:   c    d    .    .    .    .    a    b
 *                                        ^ head = 6
 *
 * The element at offset i from the front lives at (head + i) & mask, where
 * mask is storage.length - 1. Storage length is always a power of two, so the
 * wrap is one AND rather than a modulo. A full ring doubles and unwraps into
 * the new storage, with the front at index 0.
 */

import { CloseableIterator } from '../../../__internal__/closeable-iterator'
import type { Deque, DequeKind, DequeOptions } from '../deque'
import { failEmpty, failMaxCapacity, failModified, resolveCapacity, resolveIndex } from './validation'

/** Indexed storage a ring can wrap over: a plain array or a typed array. */
export interface RingStorage<A> {
  [index: number]: A | undefined
  readonly length: number
}

/** What distinguishes one deque layout from another; everything else is shared. */
export interface DequeLayout<A, S extends RingStorage<A> = RingStorage<A>> {
  readonly kind: DequeKind
  /** The most slots the layout will allocate, a power of two; growth past it throws `MAX_CAPACITY_EXCEEDED`. */
  readonly maxSlots: number
  /** Allocate storage of `length` slots, a power of two. */
  readonly allocate: (length: number) => S
  /**
   * Copy the full ring `from` into the start of `to`, front first: the slots
   * from `head` to the end, then the slots before `head`.
   */
  readonly unwrap: (from: S, head: number, to: S) => void
  /** Throw `INVALID_VALUE` if the layout cannot store the value. */
  readonly assertValue: (value: A) => void
  /** Whether a vacated slot must be overwritten so the element it held can be collected. */
  readonly releasesSlots: boolean
}

class RingIterator<A> extends CloseableIterator<A> {
  #read: ((position: number) => A) | undefined
  #modified: (() => boolean) | undefined
  #position: number
  readonly #end: number

  constructor(read: (position: number) => A, head: number, size: number, modified: () => boolean) {
    super()
    this.#read = read
    this.#position = head
    this.#end = head + size
    this.#modified = modified
  }

  next(): IteratorResult<A> {
    if (this.#modified?.()) {
      this.close()
      failModified()
    }

    if (this.#read !== undefined && this.#position < this.#end) {
      return { done: false, value: this.#read(this.#position++) }
    }

    this.close()
    return { done: true, value: undefined }
  }

  protected close(): void {
    this.#read = undefined
    this.#modified = undefined
  }
}

/** Storage a deque starts with, or returns to on `clear`, unless its capacity is smaller. */
const INITIAL_STORAGE = 8

/** The smallest power of two at least `n`, for `1 <= n <= 2 ** 30`. */
function storageLengthFor(n: number): number {
  let length = 1

  while (length < n) {
    length *= 2
  }

  return length
}

/** Build a {@link Deque} over `layout`'s storage. */
export function createDeque<A, S extends RingStorage<A>>(
  layout: DequeLayout<A, S>,
  options: DequeOptions<A>,
): Deque<A> {
  const { kind, maxSlots, allocate, unwrap, assertValue, releasesSlots } = layout
  const capacity = resolveCapacity(options.capacity)
  const resetLength = Math.min(INITIAL_STORAGE, storageLengthFor(Math.min(capacity, maxSlots)))

  let storage = allocate(resetLength)
  let mask = resetLength - 1
  let head = 0
  let size = 0
  // Bumped by every mutation; an iterator compares it on each step.
  let modifications = 0

  /** Double a full ring's storage, unwrapping it so the front lands at index 0. */
  function grow(): void {
    const length = storage.length * 2

    if (length > maxSlots) {
      failMaxCapacity()
    }

    let next: S

    try {
      next = allocate(length)
    } catch {
      return failMaxCapacity()
    }

    unwrap(storage, head, next)

    storage = next
    mask = length - 1
    head = 0
  }

  function removeFront(): A {
    const value = storage[head] as A

    if (releasesSlots) {
      storage[head] = undefined
    }

    head = (head + 1) & mask
    size -= 1
    modifications += 1
    return value
  }

  function removeBack(): A {
    const slot = (head + size - 1) & mask
    const value = storage[slot] as A

    if (releasesSlots) {
      storage[slot] = undefined
    }

    size -= 1
    modifications += 1
    return value
  }

  function pushBack(value: A): A | undefined {
    assertValue(value)
    const evicted = size === capacity ? removeFront() : undefined

    if (size === storage.length) {
      grow()
    }

    storage[(head + size) & mask] = value
    size += 1
    modifications += 1
    return evicted
  }

  function pushFront(value: A): A | undefined {
    assertValue(value)
    const evicted = size === capacity ? removeBack() : undefined

    if (size === storage.length) {
      grow()
    }

    head = (head - 1) & mask
    storage[head] = value
    size += 1
    modifications += 1
    return evicted
  }

  const readSlot = (position: number): A => storage[position & mask] as A

  function values(): IterableIterator<A> {
    const expected = modifications

    return new RingIterator(readSlot, head, size, () => modifications !== expected)
  }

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

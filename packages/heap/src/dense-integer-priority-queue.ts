import { stateBridge } from 'knotkit/wire'
import { HeapInvalidInputError } from './errors'
import type { Order } from './order'
import type { PriorityQueueSurface } from './priority-queue'

export const DENSE_INTEGER_PRIORITY_QUEUE_KINDS: readonly ['dense-integer-priority-queue-min'] = Object.freeze([
  'dense-integer-priority-queue-min',
] as const)
export type DenseIntegerPriorityQueueKind = (typeof DENSE_INTEGER_PRIORITY_QUEUE_KINDS)[number]

/** A minimum queue of numeric keys over a fixed domain of integer values. */
export interface DenseIntegerPriorityQueue extends PriorityQueueSurface<number, number> {
  readonly kind: DenseIntegerPriorityQueueKind
  /** Exclusive upper bound on a value. O(1). */
  readonly capacity: number
  /**
   * Insert a value by key. O(log(size + 1)).
   * @throws {HeapInvalidInputError} With `INVALID_VALUE` outside the declared domain or
   * `DUPLICATE_VALUE` while the value is resident.
   */
  readonly push: (key: number, value: number) => void
}

export type DenseIntegerPriorityQueueFactory = (
  capacity: number,
  keyOrder: Order<number>,
  entries?: Iterable<readonly [number, number]>,
) => DenseIntegerPriorityQueue

const MAX_CAPACITY = 0x7fff_ffff

export function isDenseQueueCapacity(capacity: number): boolean {
  return Number.isInteger(capacity) && capacity >= 0 && capacity <= MAX_CAPACITY
}

export function isDenseQueueValue(value: number, capacity: number): boolean {
  return Number.isInteger(value) && value >= 0 && value < capacity
}

const denseState = stateBridge<() => IterableIterator<readonly [number, number]>>(
  'knotkit/heap/dense-integer-priority-queue@1',
)

export function denseQueueEntries(queue: object): IterableIterator<readonly [number, number]> {
  const entries = denseState.stateOf(queue)

  if (entries === undefined) {
    throw new HeapInvalidInputError('FOREIGN_STRUCTURE', 'The queue was not produced by knotkit/heap')
  }

  return entries()
}

/**
 * Allocate a binary min queue for integer values in `[0, capacity)`.
 * Keys and positions are indexed by value. Floyd heapify preserves O(n) initial
 * construction after allocating O(capacity) storage.
 *
 * @throws {HeapInvalidInputError} With `INVALID_CAPACITY` for a capacity outside
 * the nonnegative signed 32-bit range, `INVALID_VALUE` for an initial value
 * outside the domain, or `DUPLICATE_VALUE` for a repeated initial value.
 */
export function denseIntegerMinPriorityQueue(
  capacity: number,
  keyOrder: Order<number>,
  entries?: Iterable<readonly [number, number]>,
): DenseIntegerPriorityQueue {
  return buildDenseQueue(capacity, keyOrder, entries, true)
}

/** Restore a separately validated array in its original heap order. */
export function restoreDenseIntegerPriorityQueue(
  capacity: number,
  keyOrder: Order<number>,
  entries: Iterable<readonly [number, number]>,
): DenseIntegerPriorityQueue {
  return buildDenseQueue(capacity, keyOrder, entries, false)
}

function buildDenseQueue(
  capacity: number,
  keyOrder: Order<number>,
  entries: Iterable<readonly [number, number]> | undefined,
  heapify: boolean,
): DenseIntegerPriorityQueue {
  if (!isDenseQueueCapacity(capacity)) {
    throw new HeapInvalidInputError(
      'INVALID_CAPACITY',
      `Capacity must be a nonnegative integer at most ${MAX_CAPACITY}`,
    )
  }

  const keys = new Float64Array(capacity)
  const values = new Int32Array(capacity)
  // Zero represents absence. Occupied positions are stored one higher than their heap slot.
  const positions = new Int32Array(capacity)

  let size = 0

  function place(slot: number, value: number): void {
    values[slot] = value
    positions[value] = slot + 1
  }

  function siftUp(slot: number, value: number): void {
    const key = keys[value]

    while (slot > 0) {
      const parentSlot = (slot - 1) >>> 1
      const parent = values[parentSlot]

      if (keyOrder(keys[parent], key) <= 0) {
        break
      }

      place(slot, parent)
      slot = parentSlot
    }

    place(slot, value)
  }

  function siftDown(slot: number, value: number): void {
    const key = keys[value]

    for (let child = slot * 2 + 1; child < size; child = slot * 2 + 1) {
      const right = child + 1

      if (right < size && keyOrder(keys[values[right]], keys[values[child]]) < 0) {
        child = right
      }

      const next = values[child]

      if (keyOrder(key, keys[next]) <= 0) {
        break
      }

      place(slot, next)
      slot = child
    }

    place(slot, value)
  }

  function append(key: number, value: number): number {
    if (!isDenseQueueValue(value, capacity)) {
      throw new HeapInvalidInputError('INVALID_VALUE', `Value must be an integer in [0, ${capacity})`)
    }

    if (positions[value] !== 0) {
      throw new HeapInvalidInputError('DUPLICATE_VALUE', 'Value already present in the priority queue')
    }

    const slot = size++

    keys[value] = key
    place(slot, value)
    return slot
  }

  function slotOf(value: number): number {
    const position = positions[value]

    if (!(position > 0)) {
      throw new HeapInvalidInputError('VALUE_NOT_FOUND', 'Value is not present in the priority queue')
    }

    return position - 1
  }

  function root(): number {
    if (size === 0) {
      throw new HeapInvalidInputError('EMPTY', 'Priority queue is empty')
    }

    return values[0]
  }

  function removeAt(slot: number, value: number): void {
    size--
    positions[value] = 0

    if (slot < size) {
      const last = values[size]
      const repairDirection = slot === 0 ? -1 : keyOrder(keys[value], keys[last])

      if (repairDirection > 0) {
        siftUp(slot, last)
      } else if (repairDirection < 0) {
        siftDown(slot, last)
      } else {
        place(slot, last)
      }
    }
  }

  function pop(): number {
    const value = root()

    removeAt(0, value)
    return value
  }

  if (entries !== undefined) {
    for (const [key, value] of entries) {
      append(key, value)
    }
  }

  if (heapify) {
    for (let slot = (size >>> 1) - 1; slot >= 0; slot--) {
      siftDown(slot, values[slot])
    }
  }

  function* heapOrderEntries(): IterableIterator<readonly [number, number]> {
    for (let slot = 0; slot < size; slot++) {
      const value = values[slot]

      yield [keys[value], value]
    }
  }

  const queue: DenseIntegerPriorityQueue = {
    kind: 'dense-integer-priority-queue-min',
    capacity,
    get size() {
      return size
    },
    has: (value) => positions[value] > 0,
    keyOf: (value) => {
      slotOf(value)
      return keys[value]
    },
    peek: root,
    peekEntry: () => {
      const value = root()

      return [keys[value], value]
    },
    push: (key, value) => siftUp(append(key, value), value),
    delete: (value) => {
      const position = positions[value]

      if (!(position > 0)) {
        return false
      }

      removeAt(position - 1, value)
      return true
    },
    pop,
    popEntry: () => {
      const value = pop()

      return [keys[value], value]
    },
    updateKey: (key, value) => {
      const slot = slotOf(value)
      const direction = keyOrder(keys[value], key)

      keys[value] = key

      if (direction > 0) {
        siftUp(slot, value)
      } else if (direction < 0) {
        siftDown(slot, value)
      }
    },
    clear: () => {
      for (let slot = 0; slot < size; slot++) {
        positions[values[slot]] = 0
      }

      size = 0
    },
    entries: heapOrderEntries,
    [Symbol.iterator]: heapOrderEntries,
  }

  denseState.attach(queue, heapOrderEntries)
  return queue
}

import { DisjointSetInvalidInputError, type DisjointSet } from 'knotkit/disjoint-set'
import { HeapInvalidInputError } from 'knotkit/heap'
import type { PriorityQueueFactory } from './injection'

/** Eager Prim's binary heap with Floyd heapify and a vertex-to-slot index for decrease-key. */
export const baselineHeap: PriorityQueueFactory = (compare, entries) => {
  const heap: [number, number][] = []
  const positions = new Map<number, number>()

  function append(key: number, vertex: number): number {
    if (positions.has(vertex)) {
      throw new HeapInvalidInputError('DUPLICATE_VALUE', 'Vertex already in the queue')
    }

    const slot = heap.length

    positions.set(vertex, slot)
    heap.push([key, vertex])
    return slot
  }

  function slotOf(vertex: number): number {
    const slot = positions.get(vertex)

    if (slot === undefined) {
      throw new HeapInvalidInputError('VALUE_NOT_FOUND', 'Vertex absent from the queue')
    }

    return slot
  }

  function swap(left: number, right: number): void {
    const entry = heap[left]

    heap[left] = heap[right]
    heap[right] = entry
    positions.set(heap[left][1], left)
    positions.set(entry[1], right)
  }

  function siftUp(slot: number): void {
    while (slot > 0) {
      const parent = (slot - 1) >> 1

      if (compare(heap[parent][0], heap[slot][0]) <= 0) {
        break
      }

      swap(slot, parent)
      slot = parent
    }
  }

  function siftDown(slot: number): void {
    for (let child = 2 * slot + 1; child < heap.length; child = 2 * slot + 1) {
      if (child + 1 < heap.length && compare(heap[child + 1][0], heap[child][0]) < 0) {
        child++
      }

      if (compare(heap[slot][0], heap[child][0]) <= 0) {
        break
      }

      swap(slot, child)
      slot = child
    }
  }

  function root(): readonly [number, number] {
    if (heap.length === 0) {
      throw new HeapInvalidInputError('EMPTY', 'Priority queue is empty')
    }

    return heap[0]
  }

  function removeAt(slot: number): readonly [number, number] {
    const removed = heap[slot]
    const last = heap.pop()!

    positions.delete(removed[1])

    if (slot < heap.length) {
      heap[slot] = last
      positions.set(last[1], slot)

      if (slot > 0 && compare(last[0], removed[0]) < 0) {
        siftUp(slot)
      } else {
        siftDown(slot)
      }
    }

    return removed
  }

  function popEntry(): readonly [number, number] {
    root()
    return removeAt(0)
  }

  for (const [key, vertex] of entries ?? []) {
    append(key, vertex)
  }

  for (let slot = (heap.length >> 1) - 1; slot >= 0; slot--) {
    siftDown(slot)
  }

  function* heapOrderEntries(): IterableIterator<readonly [number, number]> {
    for (const [key, vertex] of heap) {
      yield [key, vertex]
    }
  }

  return {
    kind: 'binary-priority-queue-min',
    get size() {
      return heap.length
    },
    has: (vertex) => positions.has(vertex),
    keyOf: (vertex) => heap[slotOf(vertex)][0],
    peek: () => root()[1],
    peekEntry: () => {
      const [key, vertex] = root()

      return [key, vertex]
    },
    push: (key, vertex) => {
      siftUp(append(key, vertex))
    },
    delete: (vertex) => {
      const slot = positions.get(vertex)

      if (slot === undefined) {
        return false
      }

      removeAt(slot)
      return true
    },
    updateKey: (key, vertex) => {
      const slot = slotOf(vertex)
      const entry = heap[slot]
      const direction = compare(key, entry[0])

      entry[0] = key

      if (direction < 0) {
        siftUp(slot)
      } else if (direction > 0) {
        siftDown(slot)
      }
    },
    pop: () => popEntry()[1],
    popEntry,
    clear: () => {
      heap.length = 0
      positions.clear()
    },
    entries: heapOrderEntries,
    [Symbol.iterator]: heapOrderEntries,
  }
}

/** Dense union-find with union by size and path compression by halving. */
export function baselineUnionFind(size: number): DisjointSet<number> {
  if (!Number.isSafeInteger(size) || size < 0 || size > 0x7fffffff) {
    throw new DisjointSetInvalidInputError('SIZE_OUT_OF_RANGE', 'Invalid dense disjoint-set size')
  }

  const parent = new Int32Array(size)
  const sizes = new Int32Array(size).fill(1)

  let setCount = size

  for (let id = 0; id < size; id++) {
    parent[id] = id
  }

  const has = (id: number): boolean => Number.isSafeInteger(id) && id >= 0 && id < size

  function find(id: number): number {
    if (!has(id)) {
      throw new DisjointSetInvalidInputError('ELEMENT_NOT_FOUND', 'Vertex absent from the disjoint set')
    }

    while (id !== parent[id]) {
      parent[id] = parent[parent[id]]
      id = parent[id]
    }

    return id
  }

  function* elements(): IterableIterator<number> {
    for (let id = 0; id < size; id++) {
      yield id
    }
  }

  return {
    kind: 'indexed',
    size,
    get setCount() {
      return setCount
    },
    has,
    find,
    elements,
    areConnected: (left, right) => find(left) === find(right),
    sets: () => {
      const groups = new Map<number, number[]>()

      for (const id of elements()) {
        const root = find(id)
        const members = groups.get(root)

        if (members === undefined) {
          groups.set(root, [id])
        } else {
          members.push(id)
        }
      }

      return groups
    },
    unite: (left, right) => {
      let a = find(left)
      let b = find(right)

      if (a === b) {
        return false
      }

      if (sizes[a] < sizes[b]) {
        const smaller = a

        a = b
        b = smaller
      }

      parent[b] = a
      sizes[a] += sizes[b]
      setCount--
      return true
    },
  }
}

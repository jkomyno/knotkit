import type { KruskalOptions } from './kruskal'
import type { PrimOptions } from './prim'

/** Eager Prim's binary heap with Floyd heapify and a vertex-to-slot index for decrease-key. */
export const baselineHeap: PrimOptions['priorityQueue'] = (compare, entries) => {
  const heap = Array.from(entries ?? [], ([key, vertex]): [number, number] => [key, vertex])
  const positions: number[] = []

  function swap(left: number, right: number): void {
    const entry = heap[left]
    heap[left] = heap[right]
    heap[right] = entry
    positions[heap[left][1]] = left
    positions[entry[1]] = right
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

  for (let slot = 0; slot < heap.length; slot++) {
    positions[heap[slot][1]] = slot
  }
  for (let slot = (heap.length >> 1) - 1; slot >= 0; slot--) {
    siftDown(slot)
  }

  return {
    get size() {
      return heap.length
    },
    keyOf: (vertex) => heap[positions[vertex]][0],
    updateKey: (key, vertex) => {
      let slot = positions[vertex]
      heap[slot][0] = key
      for (let parent = (slot - 1) >> 1; slot > 0; parent = (slot - 1) >> 1) {
        if (compare(heap[parent][0], key) <= 0) {
          break
        }
        swap(slot, parent)
        slot = parent
      }
    },
    popEntry: () => {
      const first = heap[0]
      swap(0, heap.length - 1)
      heap.pop()
      siftDown(0)
      return first
    },
  }
}

type SizedComponents = ReturnType<KruskalOptions['disjointSet']> & { readonly size: number }

/** Dense union-find with union by size and path compression by halving. */
export function baselineUnionFind(size: number): SizedComponents {
  const parent = new Int32Array(size)
  const sizes = new Int32Array(size).fill(1)
  for (let id = 0; id < size; id++) {
    parent[id] = id
  }

  function find(id: number): number {
    while (id !== parent[id]) {
      parent[id] = parent[parent[id]]
      id = parent[id]
    }
    return id
  }

  return {
    size,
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
      return true
    },
  }
}

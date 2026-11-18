import { leastRecentlyUsedCache, type Cache } from '@knotkit/cache'
import { denseBitset } from '@knotkit/bitset'
import { splitmix32, uniformInt } from '@knotkit/prng'
import { maxBinaryHeap, minBinaryHeap, type BinaryHeap } from '@knotkit/heap'
import { invertedIndex } from '@knotkit/inverted-index'
import type { ClusterPostings } from './injection'
import type { Neighbor } from './search'

export function packedPostings(assignments: readonly number[]): ClusterPostings {
  return invertedIndex(assignments, (cluster) => [cluster])
}

/** Order by increasing squared distance, then input position. Shared by the neighbor heaps and HNSW pruning. */
export function compareNeighbors(a: Neighbor, b: Neighbor): number {
  return a.squaredDistance - b.squaredDistance || a.id - b.id
}

export function nearestNeighborHeap(): BinaryHeap<Neighbor> {
  return minBinaryHeap(compareNeighbors)
}

/** The furthest neighbor is first. At equal distance, the larger input position is first. */
export function neighborHeap(): BinaryHeap<Neighbor> {
  return maxBinaryHeap(compareNeighbors)
}

/** A reproducible integer sampler for graph initialization and build order. */
export function seededIntegers(seed: number): (bound: number) => number {
  const random = splitmix32(seed)
  return (bound) => uniformInt(random, bound)
}

/** Track the dense record positions already scored in a traversal. */
export function visitedPositions(): Pick<ReturnType<typeof denseBitset>, 'add'> {
  return denseBitset()
}

/** Equal-size file blocks use entry-count LRU. A zero-page budget bypasses the cache. */
export function pageCache(capacity: number): Cache<number, Uint8Array> | undefined {
  return capacity > 0 ? leastRecentlyUsedCache<number, Uint8Array>({ capacity }) : undefined
}

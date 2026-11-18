import { leastRecentlyUsedCache, type Cache } from '@knotkit/cache'
import { denseBitset } from '@knotkit/bitset'
import { type RandomSource, splitmix32, uniformInt } from '@knotkit/prng'
import { maxBinaryHeap, minBinaryHeap, type BinaryHeap } from '@knotkit/heap'
import { invertedIndex } from '@knotkit/inverted-index'
import type { ClusterPostings } from './injection'
import type { Neighbor } from './search'

export function packedPostings(assignments: readonly number[]): ClusterPostings {
  return invertedIndex(assignments, (cluster) => [cluster])
}

export function compareNeighbors(a: Neighbor, b: Neighbor): number {
  return a.squaredDistance - b.squaredDistance || a.id - b.id
}

export function nearestNeighborHeap(): BinaryHeap<Neighbor> {
  return minBinaryHeap(compareNeighbors)
}

export function neighborHeap(): BinaryHeap<Neighbor> {
  return maxBinaryHeap(compareNeighbors)
}

export function seededRandom(seed: number): RandomSource {
  return splitmix32(seed)
}

export function seededIntegers(seed: number): (bound: number) => number {
  const random = seededRandom(seed)
  return (bound) => uniformInt(random, bound)
}

export function visitedPositions(): Pick<ReturnType<typeof denseBitset>, 'add'> {
  return denseBitset()
}

export function pageCache(capacity: number): Cache<number, Uint8Array> | undefined {
  return capacity > 0 ? leastRecentlyUsedCache<number, Uint8Array>({ capacity }) : undefined
}

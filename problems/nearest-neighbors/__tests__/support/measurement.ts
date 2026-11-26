import type { Neighbor } from '../../src/index'

export const RECALL_TARGET = 0.95

export function countHits(neighbors: readonly Neighbor[], truth: ReadonlySet<number>): number {
  let hits = 0

  for (const hit of neighbors) {
    if (truth.has(hit.id)) {
      hits += 1
    }
  }

  return hits
}

export function p95(times: readonly number[]): number {
  return times.toSorted((a, b) => a - b)[Math.ceil(times.length * 0.95) - 1]
}

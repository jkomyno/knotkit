import { layoutRows } from 'knotkit/testing'
import {
  NeighborCount,
  NEAREST_NEIGHBOR_KINDS,
  __NEAREST_NEIGHBOR_LAYOUTS,
  type SearchResult,
  type Vector,
  exhaustiveFlat,
} from '../../src/index'

export const K: NeighborCount = NeighborCount.make(10)
export const TRAINING = { clusters: 16, iterations: 6, subquantizers: 4, codewords: 16 } as const
export const PROBES: readonly number[] = [1, 4, TRAINING.clusters]

export interface Workload {
  readonly kind: string
  readonly probes: number | null
  readonly search: (query: Vector) => SearchResult
}

export function buildWorkloads(vectors: readonly Vector[]): Workload[] {
  const exact = exhaustiveFlat(vectors)
  const rows: Workload[] = [{ kind: 'exhaustive-flat', probes: null, search: (query) => exact.search(query, K) }]

  for (const [kind, build] of layoutRows(NEAREST_NEIGHBOR_KINDS, __NEAREST_NEIGHBOR_LAYOUTS)) {
    const index = build(vectors, TRAINING)

    for (const probes of PROBES) {
      const options = { probes, k: K }

      rows.push({ kind, probes, search: (query) => index.search(query, options) })
    }
  }

  return rows
}

import type { Graph } from 'src'
import { loadFixtures } from '../support/fixtures'

export const benchmarkSink: Float64Array = new Float64Array(1)

export const BENCH_OPTIONS = {
  iterations: 30,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

export const LARGE_BENCH_OPTIONS = {
  iterations: 8,
  time: 0,
  warmupIterations: 2,
  warmupTime: 0,
} as const

export const BENCH_VERTEX_COUNTS: readonly number[] = [1_000, 10_000, 40_000, 100_000]

export const NAIVE_BENCH_VERTEX_LIMIT = 1_000

export interface BenchGraph {
  readonly name: string
  readonly vertexCount: number
  readonly graph: Graph
  readonly options: typeof BENCH_OPTIONS | typeof LARGE_BENCH_OPTIONS
}

export function loadBenchGraphs(): readonly BenchGraph[] {
  const fixtures = loadFixtures()

  return BENCH_VERTEX_COUNTS.map((vertexCount) => {
    const fixture = fixtures.find((candidate) => candidate.vertexCount === vertexCount)

    if (fixture === undefined) {
      throw new Error(`No vendored fixture has ${vertexCount} vertices`)
    }

    return {
      name: fixture.name,
      vertexCount,
      graph: fixture.load(),
      options: vertexCount >= 40_000 ? LARGE_BENCH_OPTIONS : BENCH_OPTIONS,
    }
  })
}

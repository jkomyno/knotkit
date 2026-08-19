import type { Graph } from 'src'
import { loadFixtures } from '../support/fixtures'

/**
 * Scratch slot every timed body writes a checksum into, so the optimiser
 * cannot drop work whose result is otherwise unobserved.
 */
export const benchmarkSink: Float64Array = new Float64Array(1)

/** Sample counts for the graphs up to ten thousand vertices. */
export const BENCH_OPTIONS = {
  iterations: 30,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

/** Lower sample count for the forty-thousand and hundred-thousand vertex graphs. */
export const LARGE_BENCH_OPTIONS = {
  iterations: 8,
  time: 0,
  warmupIterations: 2,
  warmupTime: 0,
} as const

/**
 * The size ladder the benchmark reports: one representative graph at roughly
 * a thousand, ten thousand, forty thousand, and a hundred thousand vertices.
 *
 * Four sizes out of the vendored seventeen, deliberately. The suite exists to
 * separate layouts within a solver family, and running all 68 graphs would
 * spend most of its wall clock re-confirming the ordering already visible at
 * these four. The conformance suite is what covers the full set.
 */
export const BENCH_VERTEX_COUNTS: readonly number[] = [1_000, 10_000, 40_000, 100_000]

/** The vertex count below which the naive baseline is cheap enough to time at all. */
export const NAIVE_BENCH_VERTEX_LIMIT = 1_000

/** One graph selected for the ladder, parsed once at module scope so no timed body pays for the parser. */
export interface BenchGraph {
  readonly name: string
  readonly vertexCount: number
  readonly graph: Graph
  /** Sample counts scaled to this graph's size. */
  readonly options: typeof BENCH_OPTIONS | typeof LARGE_BENCH_OPTIONS
}

/**
 * Load the ladder: the lowest-indexed vendored graph at each target size.
 *
 * Parsing happens here, at module scope, and never inside a `bench` body —
 * the tokenizer would otherwise dominate the measurement of the smaller
 * graphs and hide exactly the differences the suite is looking for.
 */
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

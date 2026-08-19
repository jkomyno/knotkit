/**
 * Scratch slot that every timed body writes a checksum into, so the optimiser
 * cannot drop work whose result is otherwise unobserved.
 */
export const benchmarkSink: Float64Array = new Float64Array(1)

/** Sample counts scaled to the workload: whole-structure operations per body. */
export const BENCH_OPTIONS = {
  iterations: 200,
  time: 0,
  warmupIterations: 20,
  warmupTime: 0,
} as const

/** Lower sample count for the 10_000-element workloads. */
export const LARGE_BENCH_OPTIONS = {
  iterations: 40,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

import { benchmarkSink } from '@knotkit/testing'

export const sink: Float64Array = benchmarkSink()

export const BENCH_OPTIONS = {
  iterations: 200,
  time: 0,
  warmupIterations: 20,
  warmupTime: 0,
} as const

export const LARGE_BENCH_OPTIONS = {
  iterations: 40,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

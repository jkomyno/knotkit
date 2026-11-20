import { splitmix32 } from '@knotkit/prng'
import { benchmarkSink } from '@knotkit/testing'

export const sink: Float64Array = benchmarkSink()

export const SEED = 42

export const BENCH_OPTIONS = {
  iterations: 200,
  time: 0,
  warmupIterations: 20,
  warmupTime: 0,
} as const

export const LARGE_BENCH_OPTIONS = {
  iterations: 20,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

interface BenchRunOptions {
  readonly iterations: number
  readonly time: number
  readonly warmupIterations: number
  readonly warmupTime: number
}

export const POPULATIONS: readonly { readonly size: number; readonly options: BenchRunOptions }[] = [
  { size: 1_000, options: BENCH_OPTIONS },
  { size: 100_000, options: LARGE_BENCH_OPTIONS },
]

export function values(size: number): readonly number[] {
  const result: number[] = []

  for (let index = 0; index < size; index += 1) {
    result.push(index)
  }

  return result
}

export function weights(size: number, seed: number = SEED): readonly number[] {
  const random = splitmix32(seed)
  const result: number[] = []

  for (let index = 0; index < size; index += 1) {
    result.push(random() + Number.MIN_VALUE)
  }

  return result
}

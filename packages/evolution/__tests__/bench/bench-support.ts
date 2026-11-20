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
  iterations: 30,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

export interface BenchRunOptions {
  readonly iterations: number
  readonly time: number
  readonly warmupIterations: number
  readonly warmupTime: number
}

export function permutation(length: number, seed: number = SEED): readonly number[] {
  const random = splitmix32(seed)
  const result: number[] = []

  for (let index = 0; index < length; index += 1) {
    result.push(index)
  }

  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1))
    const value = result[index]
    result[index] = result[other]
    result[other] = value
  }

  return result
}

export function scores(size: number, seed: number = SEED): readonly number[] {
  const random = splitmix32(seed)
  const result: number[] = []

  for (let index = 0; index < size; index += 1) {
    result.push(random() * 1_000)
  }

  return result
}

export function displacement(candidate: readonly number[]): number {
  let total = 0

  for (let index = 0; index < candidate.length; index += 1) {
    total += Math.abs(candidate[index] - index)
  }

  return total
}

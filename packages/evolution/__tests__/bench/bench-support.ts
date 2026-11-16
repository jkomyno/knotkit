import { splitmix32 } from '@knotkit/prng'
import { benchmarkSink } from '@knotkit/testing'

/**
 * Scratch slot that every timed body writes a checksum into, so the optimiser
 * cannot drop work whose result is otherwise unobserved.
 */
export const sink: Float64Array = benchmarkSink()

/** Seed shared by every deterministic input builder and every timed source. */
export const SEED = 42

/** Sample counts scaled to the small workloads: one whole pass per timed body. */
export const BENCH_OPTIONS = {
  iterations: 200,
  time: 0,
  warmupIterations: 20,
  warmupTime: 0,
} as const

/** Lower sample count for the workloads that touch a whole population. */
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

/** A deterministic permutation of `0..length - 1`, shuffled with a seeded source. */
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

/** Deterministic finite scores with plenty of distinct values, so ranking does real work. */
export function scores(size: number, seed: number = SEED): readonly number[] {
  const random = splitmix32(seed)
  const result: number[] = []

  for (let index = 0; index < size; index += 1) {
    result.push(random() * 1_000)
  }

  return result
}

/** Distance of a permutation from the identity: a cheap, finite, order-sensitive objective. */
export function displacement(candidate: readonly number[]): number {
  let total = 0

  for (let index = 0; index < candidate.length; index += 1) {
    total += Math.abs(candidate[index] - index)
  }

  return total
}

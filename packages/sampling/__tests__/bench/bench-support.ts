import { splitmix32 } from '@knotkit/prng'
import { benchmarkSink } from '@knotkit/testing'

/**
 * Scratch slot that every timed body writes a checksum into, so the optimiser
 * cannot drop work whose result is otherwise unobserved.
 */
export const sink: Float64Array = benchmarkSink()

/** Seed shared by every deterministic input builder and every timed source. */
export const SEED = 42

/** Sample counts scaled to the small population: one pass per timed body. */
export const BENCH_OPTIONS = {
  iterations: 200,
  time: 0,
  warmupIterations: 20,
  warmupTime: 0,
} as const

/** Lower sample count for the 100,000-element populations. */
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

/** Population sizes every workload sweeps, paired with their sample budget. */
export const POPULATIONS: readonly { readonly size: number; readonly options: BenchRunOptions }[] = [
  { size: 1_000, options: BENCH_OPTIONS },
  { size: 100_000, options: LARGE_BENCH_OPTIONS },
]

/** Deterministic ascending payload of `size` values, built once per workload. */
export function values(size: number): readonly number[] {
  const result: number[] = []

  for (let index = 0; index < size; index += 1) {
    result.push(index)
  }

  return result
}

/** Deterministic positive weights in `(0, 1]`, spread over several magnitudes. */
export function weights(size: number, seed: number = SEED): readonly number[] {
  const random = splitmix32(seed)
  const result: number[] = []

  for (let index = 0; index < size; index += 1) {
    result.push(random() + Number.MIN_VALUE)
  }

  return result
}

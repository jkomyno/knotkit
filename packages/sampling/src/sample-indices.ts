import { type RandomSource, uniformInt } from '@knotkit/prng'
import { assertPopulationSize, assertSampleSize } from './internal/validation'

/**
 * Sample a uniform subset of `0..populationSize - 1` in ascending order.
 *
 * Floyd's algorithm uses O(sampleSize) expected auxiliary space, followed by
 * an O(sampleSize log sampleSize) canonical sort. The inputs are not mutated.
 *
 * @throws {SamplingInvalidInputError} With code `INVALID_POPULATION_SIZE` when
 * `populationSize` is not a safe integer in `0..2^32`, or
 * `INVALID_SAMPLE_SIZE` when `sampleSize` is not representable or exceeds the
 * population.
 * @throws {PrngInvalidInputError} With code `INVALID_SOURCE_VALUE` when the
 * random source returns a value outside `[0, 1)`.
 */
export function sampleIndices(random: RandomSource, populationSize: number, sampleSize: number): readonly number[] {
  assertPopulationSize(populationSize)
  assertSampleSize(sampleSize, populationSize)

  const selected = new Set<number>()

  for (let index = populationSize - sampleSize; index < populationSize; index += 1) {
    const candidate = uniformInt(random, index + 1)
    selected.add(selected.has(candidate) ? index : candidate)
  }

  return [...selected].toSorted((left, right) => left - right)
}

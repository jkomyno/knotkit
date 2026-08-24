import { makeOrder, minPriorityQueue, type Order } from '@knotkit/heap'
import { type RandomSource, uniformInt } from '@knotkit/prng'
import { assertWeightedSampleSize, UINT32_RANGE, validateWeights } from './internal/validation'

interface WeightedKey {
  readonly score: number
  readonly index: number
}

const weightedKeyOrder: Order<WeightedKey> = makeOrder((left, right) => {
  if (left.score !== right.score) {
    return left.score < right.score ? -1 : 1
  }

  return left.index > right.index ? -1 : left.index < right.index ? 1 : 0
})

/**
 * Sample weighted indices without replacement in ascending source order.
 *
 * Uses Efraimidis-Spirakis logarithmic keys and a bounded min priority queue,
 * taking O(weights.length log sampleSize) time and O(sampleSize) auxiliary
 * space. Zero-weight entries are ineligible, equal keys prefer the lower
 * source index, and the weights are not mutated.
 *
 * @throws {SamplingInvalidInputError} With code `INVALID_WEIGHT` when a weight
 * is negative or non-finite, `INVALID_SAMPLE_SIZE` when `sampleSize` is not a
 * valid array size, or `INSUFFICIENT_POSITIVE_WEIGHT` when too few weights are
 * positive.
 * @throws {PrngInvalidInputError} With code `INVALID_SOURCE_VALUE` when the
 * random source returns a value outside `[0, 1)`.
 */
export function weightedSample(random: RandomSource, weights: readonly number[], sampleSize: number): number[] {
  const { positiveCount } = validateWeights(weights)
  assertWeightedSampleSize(sampleSize, weights.length, positiveCount)

  if (sampleSize === 0) {
    return []
  }

  const selected = minPriorityQueue<WeightedKey, number>(weightedKeyOrder)

  for (let index = 0; index < weights.length; index += 1) {
    const weight = weights[index] ?? 0

    if (weight === 0) {
      continue
    }

    // Larger logarithmic keys win. Subtracting a validated 32-bit draw from
    // one gives u in (0, 1], so the logarithm can never receive zero.
    const unit = 1 - uniformInt(random, UINT32_RANGE) / UINT32_RANGE
    const key: WeightedKey = { score: Math.log(unit) / weight, index }

    if (selected.size < sampleSize) {
      selected.push(key, index)
      continue
    }

    if (weightedKeyOrder(key, selected.peekEntry()[0]) > 0) {
      selected.pop()
      selected.push(key, index)
    }
  }

  const result: number[] = []

  while (!selected.isEmpty()) {
    result.push(selected.pop())
  }

  return result.toSorted((left, right) => left - right)
}

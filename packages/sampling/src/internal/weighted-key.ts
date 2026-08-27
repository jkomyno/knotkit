import { makeOrder, minPriorityQueue, type Order } from '@knotkit/heap'
import { type RandomSource, uniformInt } from '@knotkit/prng'
import { UINT32_RANGE } from './validation'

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
 * Draw one Efraimidis-Spirakis key for an entry of the given log-weight.
 *
 * Larger keys win. Subtracting a validated 32-bit draw from one gives u in
 * (0, 1], so the logarithm can never receive zero.
 *
 * The Efraimidis-Spirakis key is u^(1/w), ranked by log(u)/w. Ranking by
 * log(w) - log(-log(u)) is a strictly increasing function of that quotient, so
 * it orders identically while staying finite: the quotient overflows to
 * -Infinity for every weight below about 1.2e-307, which collapses those keys
 * into one tie and reduces the sample to a fixed index prefix. Taking the
 * log-weight rather than the weight keeps entries separable further still,
 * since a log-weight has no lower bound where the ranking degenerates.
 */
function weightedKey(random: RandomSource, logWeight: number, index: number): WeightedKey {
  const unit = 1 - uniformInt(random, UINT32_RANGE) / UINT32_RANGE

  return { score: logWeight - Math.log(-Math.log(unit)), index }
}

/**
 * Retain the indices of the `sampleSize` largest Efraimidis-Spirakis keys, in
 * ascending source order.
 *
 * `logWeightAt` reports the log-weight of one entry and returns `-Infinity` for
 * an ineligible one, which is skipped before its draw so it consumes no
 * randomness. Uses a bounded min priority queue, taking O(length log sampleSize)
 * time and O(sampleSize) auxiliary space. Callers validate `sampleSize` against
 * the eligible count before calling.
 */
export function retainLargestKeys(
  random: RandomSource,
  length: number,
  logWeightAt: (index: number) => number,
  sampleSize: number,
): readonly number[] {
  if (sampleSize === 0) {
    return []
  }

  const selected = minPriorityQueue<WeightedKey, number>(weightedKeyOrder)

  for (let index = 0; index < length; index += 1) {
    const logWeight = logWeightAt(index)

    if (logWeight === Number.NEGATIVE_INFINITY) {
      continue
    }

    const key = weightedKey(random, logWeight, index)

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

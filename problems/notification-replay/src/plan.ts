import { NotificationReplayInvalidInputError } from './errors'
import type { ReplaySummary, TopicRangeSummary } from './profile'

export interface ReplayPlan {
  /** Global maximum-degree bound, taking the better direction. */
  readonly maxDegreeBound: bigint
  /** Global Cauchy–Schwarz bound. */
  readonly l2Bound: bigint
  /** Sum of the best bounds over the shared ranges. */
  readonly upperBound: bigint
  /** True if the upper bound fits the inclusive delivery cap. */
  readonly certified: boolean
}

/** @throws {NotificationReplayInvalidInputError} INCOMPATIBLE_SUMMARIES for different snapshots or partitions. */
export function assertCompatible(events: ReplaySummary, subscriptions: ReplaySummary): void {
  const left = events.scope
  const right = subscriptions.scope

  if (
    left.snapshotId !== right.snapshotId ||
    left.topicCount !== right.topicCount ||
    left.rangeCount !== right.rangeCount
  ) {
    throw new NotificationReplayInvalidInputError(
      'INCOMPATIBLE_SUMMARIES',
      'The replay sources must share a snapshot and topic ranges',
    )
  }
}

function sumRanges(ranges: readonly TopicRangeSummary[]): TopicRangeSummary {
  let rowCount = 0
  let maxFrequency = 0
  let sumOfSquares = 0n

  for (const range of ranges) {
    rowCount += range.rowCount
    maxFrequency = Math.max(maxFrequency, range.maxFrequency)
    sumOfSquares += range.sumOfSquares
  }

  return { rowCount, maxFrequency, sumOfSquares }
}

function min(a: bigint, b: bigint): bigint {
  return a < b ? a : b
}

function floorSquareRoot(value: bigint): bigint {
  if (value < 2n) {
    return value
  }

  const halfBitLength = Math.ceil(value.toString(2).length / 2)

  let root = 1n << BigInt(halfBitLength)
  let next = (root + value / root) / 2n

  while (next < root) {
    root = next
    next = (root + value / root) / 2n
  }

  return root
}

function bounds(
  events: TopicRangeSummary,
  subscriptions: TopicRangeSummary,
): {
  readonly maxDegreeBound: bigint
  readonly l2Bound: bigint
} {
  return {
    maxDegreeBound: min(
      BigInt(events.rowCount) * BigInt(subscriptions.maxFrequency),
      BigInt(subscriptions.rowCount) * BigInt(events.maxFrequency),
    ),
    l2Bound: floorSquareRoot(events.sumOfSquares * subscriptions.sumOfSquares),
  }
}

/**
 * Plan from trusted summaries produced by prepareReplaySource in O(ranges) time and O(1) extra space.
 * An inconclusive plan needs an exact count before a replay can proceed.
 * @throws {NotificationReplayInvalidInputError} INVALID_CAP for a negative cap or
 * INCOMPATIBLE_SUMMARIES for different snapshots or partitions.
 */
export function planReplay(events: ReplaySummary, subscriptions: ReplaySummary, cap: bigint): ReplayPlan {
  assertCompatible(events, subscriptions)

  if (cap < 0n) {
    throw new NotificationReplayInvalidInputError('INVALID_CAP', 'Delivery cap must be nonnegative')
  }

  const global = bounds(sumRanges(events.ranges), sumRanges(subscriptions.ranges))

  let upperBound = 0n

  for (let range = 0; range < events.ranges.length; range += 1) {
    const local = bounds(events.ranges[range], subscriptions.ranges[range])

    upperBound += min(local.maxDegreeBound, local.l2Bound)
  }

  return { ...global, upperBound, certified: upperBound <= cap }
}

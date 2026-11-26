import { createSubscriptionIndex } from './injectables'
import { assertCompatible, type ReplayPlan, planReplay } from './plan'
import type { ReplaySource } from './profile'

export interface Delivery {
  readonly eventId: number
  readonly subscriptionId: number
}

export interface ReplayResult {
  readonly plan: ReplayPlan
  /** Present when the upper bound was inconclusive. */
  readonly exactCount: bigint | undefined
  /**
   * A fresh iterator per traversal, present when the replay fits the cap.
   * @throws {InvertedIndexInvalidInputError} MAX_CAPACITY_EXCEEDED if the index cannot hold the subscriptions.
   */
  readonly deliveries: Iterable<Delivery> | undefined
}

function countMatches(events: ReplaySource, subscriptions: ReplaySource): bigint {
  let total = 0n

  for (let topic = 0; topic < events.summary.scope.topicCount; topic += 1) {
    total += BigInt(events.count(topic)) * BigInt(subscriptions.count(topic))
  }

  return total
}

/**
 * Count deliveries in O(topics) time with the default count table, without generating pairs.
 * @throws {NotificationReplayInvalidInputError} INCOMPATIBLE_SUMMARIES for different snapshots or partitions.
 */
export function countDeliveries(events: ReplaySource, subscriptions: ReplaySource): bigint {
  assertCompatible(events.summary, subscriptions.summary)
  return countMatches(events, subscriptions)
}

/**
 * Certify the cap from summaries, falling back to an exact count on the same snapshot. Iterating an
 * allowed replay builds a subscription index, then visits events in row order and matches in subscription row order.
 * Each traversal takes O(events + subscriptions + deliveries) time and O(subscriptions) space.
 * @throws {NotificationReplayInvalidInputError} INVALID_CAP for a negative cap or
 * INCOMPATIBLE_SUMMARIES for different snapshots or partitions.
 */
export function replay(events: ReplaySource, subscriptions: ReplaySource, cap: bigint): ReplayResult {
  const plan = planReplay(events.summary, subscriptions.summary, cap)
  const exactCount = plan.certified ? undefined : countMatches(events, subscriptions)

  if (exactCount !== undefined && exactCount > cap) {
    return { plan, exactCount, deliveries: undefined }
  }

  const deliveries: Iterable<Delivery> = {
    *[Symbol.iterator]() {
      const index = createSubscriptionIndex(subscriptions.topics, (topic) => [topic])

      for (let eventId = 0; eventId < events.topics.length; eventId += 1) {
        for (const subscriptionId of index.postings(events.topics[eventId])) {
          yield { eventId, subscriptionId }
        }
      }
    },
  }

  return { plan, exactCount, deliveries }
}

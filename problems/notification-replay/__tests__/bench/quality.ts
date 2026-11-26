import { countDeliveries, planReplay, prepareReplaySource } from '../../src/index'
import { deliveryCap, loadFixtures, loadRotatedFixtures, rangeCounts, topicCount } from '../support/fixtures'

const decisions = loadFixtures().map((fixture) => {
  const { name, eventTopics, subscriptionTopics } = fixture.load()
  const scope = { snapshotId: name, topicCount, rangeCount: 100 }
  const events = prepareReplaySource(scope, eventTopics)
  const subscriptions = prepareReplaySource(scope, subscriptionTopics)
  const plan = planReplay(events.summary, subscriptions.summary, deliveryCap)

  return {
    scenario: name,
    uniform: (eventTopics.length * subscriptionTopics.length) / topicCount,
    maxDegree: plan.maxDegreeBound.toString(),
    l2: plan.l2Bound.toString(),
    sharedRanges: plan.upperBound.toString(),
    exact: countDeliveries(events, subscriptions).toString(),
    certified: plan.certified,
  }
})
console.table(decisions)

const fixtures = loadRotatedFixtures()
const exactBytes = 2 * Uint32Array.BYTES_PER_ELEMENT * topicCount
const comparison = rangeCounts.map((rangeCount) => {
  let certified = 0

  for (const { name, eventTopics, subscriptionTopics } of fixtures) {
    const scope = { snapshotId: name, topicCount, rangeCount }
    const events = prepareReplaySource(scope, eventTopics)
    const subscriptions = prepareReplaySource(scope, subscriptionTopics)
    const plan = planReplay(events.summary, subscriptions.summary, deliveryCap)
    const exact = countDeliveries(events, subscriptions)

    if (plan.upperBound < exact) {
      throw new Error(`Unsafe bound for ${name} with ${rangeCount} ranges`)
    }

    if (plan.certified) {
      certified += 1
    }
  }

  // Per range and source: two uint32s and one uint64. Fixed-width payload model, excluding headers.
  const summaryBytes = 2 * rangeCount * (2 * Uint32Array.BYTES_PER_ELEMENT + BigUint64Array.BYTES_PER_ELEMENT)

  return {
    ranges: rangeCount,
    certified,
    exactCountsNeeded: fixtures.length - certified,
    summaryBytes,
    meanBytesWithFallback: summaryBytes + (exactBytes * (fixtures.length - certified)) / fixtures.length,
  }
})

console.table(comparison)
console.log(`Trials per range count: ${fixtures.length}. Bytes for an exact count alone: ${exactBytes}.`)

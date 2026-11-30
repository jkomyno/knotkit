import { benchmarkSink, layoutRows, benchmarkTest } from 'knotkit/testing'
import {
  FREQUENCY_TABLE_KINDS,
  FREQUENCY_TABLE_PRESETS,
  countDeliveries,
  planReplay,
  prepareReplaySource,
  replay,
} from 'src/index'
import { test } from 'bun:test'
import { deliveryCap, loadRotatedFixtures, rangeCounts, topicCount } from '../support/fixtures'

const benchmark = benchmarkTest(test)

const sink = benchmarkSink()
const iterations = { iterations: 40, time: 0, warmupIterations: 15, warmupTime: 0 }
const fixtures = loadRotatedFixtures()
const { name, eventTopics, subscriptionTopics } = fixtures[8]
const scope = { snapshotId: name, topicCount, rangeCount: 100 }

benchmark('build two source profiles (ranges = 100)', async ({ bench }) => {
  const layouts = layoutRows(FREQUENCY_TABLE_KINDS, FREQUENCY_TABLE_PRESETS).map(([kind]) =>
    bench(kind, () => {
      const events = prepareReplaySource(scope, eventTopics, kind)
      const subscriptions = prepareReplaySource(scope, subscriptionTopics, kind)

      sink[0] = events.summary.ranges[0].rowCount + subscriptions.summary.ranges[0].rowCount
    }),
  )

  await bench.compare(...layouts, iterations)
})

benchmark('count or bound deliveries from precomputed inputs', async ({ bench }) => {
  const prepared = rangeCounts.map((rangeCount) => {
    const caseScope = { ...scope, rangeCount }

    return {
      rangeCount,
      events: prepareReplaySource(caseScope, eventTopics),
      subscriptions: prepareReplaySource(caseScope, subscriptionTopics),
    }
  })
  const baseline = prepared[0]
  const exact = bench('exact keyed count', () => {
    sink[0] = Number(countDeliveries(baseline.events, baseline.subscriptions))
  })
  const bounds = prepared.map(({ rangeCount, events, subscriptions }) =>
    bench(`summary upper bound (ranges = ${rangeCount})`, () => {
      sink[0] = Number(planReplay(events.summary, subscriptions.summary, deliveryCap).upperBound)
    }),
  )

  await bench.compare(exact, ...bounds, iterations)
})

benchmark('stream a certified replay (deliveries = 12000)', async ({ bench }) => {
  const result = replay(
    prepareReplaySource(scope, eventTopics),
    prepareReplaySource(scope, subscriptionTopics),
    deliveryCap,
  )
  const { deliveries } = result

  if (!result.plan.certified || deliveries === undefined) {
    throw new Error('Expected a certified replay')
  }

  await bench('index subscriptions and stream deliveries', () => {
    let checksum = 0

    for (const { subscriptionId } of deliveries) {
      checksum += subscriptionId
    }

    sink[0] = checksum
  }).run(iterations)
})

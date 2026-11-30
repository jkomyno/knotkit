import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { layoutRows } from 'knotkit/testing'
import {
  FREQUENCY_TABLE_KINDS,
  FREQUENCY_TABLE_PRESETS,
  countDeliveries,
  planReplay,
  prepareReplaySource,
  replay,
} from 'src/index'
import { describe, expect, it } from 'bun:test'
import { deliveryCap, fixtureUrl, loadFixtures, rowsPerSource, topicCount } from '../support/fixtures'

const expected = [
  { bound: 1_012_000n, exact: 1_012_000n, l2: 1_012_000n },
  { bound: 12_000n, exact: 12_000n, l2: 1_012_000n },
  { bound: 1_012_000n, exact: 12_000n, l2: 1_012_000n },
  { bound: 42_824n, exact: 42_800n, l2: 43_202n },
]

describe('notification replay fixtures', () => {
  it('pins the source data', () => {
    expect(createHash('sha256').update(readFileSync(fixtureUrl)).digest('hex')).toBe(
      'b1a01a32f29b711c3f93157aba8c19fd418e46315629d3a35807192b4a37f3bc',
    )
    expect(loadFixtures()).toHaveLength(expected.length)
  })

  for (const [kind] of layoutRows(FREQUENCY_TABLE_KINDS, FREQUENCY_TABLE_PRESETS)) {
    it(`reproduces the bounds and counts (layout = ${kind})`, () => {
      for (const [index, fixture] of loadFixtures().entries()) {
        const scope = { snapshotId: fixture.name, topicCount, rangeCount: 100 }
        const { eventTopics, subscriptionTopics } = fixture.load()

        expect(eventTopics).toHaveLength(rowsPerSource)
        expect(subscriptionTopics).toHaveLength(rowsPerSource)

        const events = prepareReplaySource(scope, eventTopics, kind)
        const subscriptions = prepareReplaySource(scope, subscriptionTopics, kind)
        const { bound, exact, l2 } = expected[index]

        expect(planReplay(events.summary, subscriptions.summary, deliveryCap)).toMatchObject({
          upperBound: bound,
          l2Bound: l2,
          certified: bound <= deliveryCap,
        })
        expect(countDeliveries(events, subscriptions)).toBe(exact)

        const result = replay(events, subscriptions, deliveryCap)

        expect(result.exactCount).toBe(bound <= deliveryCap ? undefined : exact)
        expect(result.deliveries !== undefined).toBe(exact <= deliveryCap)
        let deliveries = 0n

        for (const { eventId, subscriptionId } of result.deliveries ?? []) {
          if (eventTopics[eventId] !== subscriptionTopics[subscriptionId]) {
            throw new Error('A delivery connects different topics')
          }

          deliveries += 1n
        }

        expect(deliveries).toBe(exact <= deliveryCap ? exact : 0n)
      }
    })
  }
})

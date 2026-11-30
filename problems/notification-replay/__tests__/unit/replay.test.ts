import fc from 'fast-check'
import { captureError } from 'knotkit/testing'
import {
  NotificationReplayInvalidInputError,
  type NotificationReplayInvalidInputErrorCode,
  type ReplaySummary,
  countDeliveries,
  planReplay,
  prepareReplaySource,
  replay,
} from 'src/index'
import { describe, expect, it } from 'bun:test'

const scope = { snapshotId: 'replay-1', topicCount: 3, rangeCount: 1 }

const replayError = (code: NotificationReplayInvalidInputErrorCode) =>
  expect.objectContaining({ moduleName: '@knotkit/problem-notification-replay', _tag: 'InvalidInputError', code })

describe('replay', () => {
  it('counts on demand and streams matching row IDs at the inclusive cap', () => {
    const events = prepareReplaySource(scope, [0, 0, 1])
    const subscriptions = prepareReplaySource(scope, [0, 2, 2])

    expect(planReplay(events.summary, subscriptions.summary, 2n).certified).toBe(false)
    const result = replay(events, subscriptions, 2n)

    expect(result.exactCount).toBe(2n)
    const expected = [
      { eventId: 0, subscriptionId: 0 },
      { eventId: 1, subscriptionId: 0 },
    ]

    expect(Array.from(result.deliveries ?? [])).toEqual(expected)
    expect(Array.from(result.deliveries ?? [])).toEqual(expected)
    expect(replay(events, subscriptions, 1n)).toMatchObject({ exactCount: 2n, deliveries: undefined })
  })

  it('uses the same event snapshot for counts and delivery generation after input changes', () => {
    const topics = [0]
    const events = prepareReplaySource(scope, topics)
    const subscriptions = prepareReplaySource(scope, [0])

    topics[0] = 2

    const result = replay(events, subscriptions, 1n)

    expect(result.exactCount).toBeUndefined()
    expect(Array.from(result.deliveries ?? [])).toEqual([{ eventId: 0, subscriptionId: 0 }])
  })

  it('certifies an empty replay at a zero cap', () => {
    const emptyScope = { snapshotId: 'empty', topicCount: 0, rangeCount: 1 }
    const events = prepareReplaySource(emptyScope, [])
    const subscriptions = prepareReplaySource(emptyScope, [])
    const result = replay(events, subscriptions, 0n)

    expect(result.plan).toMatchObject({ certified: true, upperBound: 0n })
    expect(result.exactCount).toBeUndefined()
    expect(Array.from(result.deliveries ?? [])).toEqual([])
  })
})

describe('planReplay', () => {
  it('rejects changes to snapshot, topic domain, or shared ranges', () => {
    const events = prepareReplaySource(scope, [1])

    for (const differentScope of [
      { ...scope, snapshotId: 'replay-2' },
      { ...scope, topicCount: 4 },
      { ...scope, rangeCount: 2 },
    ]) {
      const subscriptions = prepareReplaySource(differentScope, [1])

      expect(() => planReplay(events.summary, subscriptions.summary, 1n)).toThrow(replayError('INCOMPATIBLE_SUMMARIES'))
      expect(() => replay(events, subscriptions, 1n)).toThrow(replayError('INCOMPATIBLE_SUMMARIES'))
    }
  })

  it('rejects a negative cap', () => {
    const { summary } = prepareReplaySource(scope, [])
    const error = captureError(() => planReplay(summary, summary, -1n))

    expect(error).toBeInstanceOf(NotificationReplayInvalidInputError)
    expect(error).toEqual(replayError('INVALID_CAP'))
  })

  it('certifies large integer bounds without rounding through Number', () => {
    const rowCount = 4_000_000_001
    const exact = 16_000_000_008_000_000_001n
    const summary: ReplaySummary = {
      scope: { ...scope, topicCount: 1 },
      ranges: [{ rowCount, maxFrequency: rowCount, sumOfSquares: exact }],
    }

    expect(planReplay(summary, summary, exact - 1n)).toEqual({
      upperBound: exact,
      maxDegreeBound: exact,
      l2Bound: exact,
      certified: false,
    })
  })

  it('bounds the exact number of deliveries for arbitrary shared ranges', () => {
    const input = fc.array(fc.integer({ min: 0, max: 6 }), { maxLength: 20 })

    fc.assert(
      fc.property(input, input, fc.integer({ min: 1, max: 7 }), (eventTopics, subscriptionTopics, rangeCount) => {
        const caseScope = { ...scope, topicCount: 7, rangeCount }
        const events = prepareReplaySource(caseScope, eventTopics)
        const subscriptions = prepareReplaySource(caseScope, subscriptionTopics)

        let exact = 0n

        for (const eventTopic of eventTopics) {
          for (const subscriptionTopic of subscriptionTopics) {
            if (eventTopic === subscriptionTopic) {
              exact += 1n
            }
          }
        }

        expect(countDeliveries(events, subscriptions)).toBe(exact)
        const atCap = planReplay(events.summary, subscriptions.summary, exact)

        expect(atCap.upperBound).toBeGreaterThanOrEqual(exact)
        expect(atCap.upperBound).toBeLessThanOrEqual(atCap.l2Bound)
        expect(atCap.upperBound).toBeLessThanOrEqual(atCap.maxDegreeBound)
        const smallerCap = exact > 0n ? exact - 1n : 0n
        const belowCap = planReplay(events.summary, subscriptions.summary, smallerCap)

        expect(belowCap.certified && smallerCap < exact).toBe(false)
      }),
      { seed: 2512, numRuns: 300 },
    )
  })
})

describe('prepareReplaySource', () => {
  it('rejects a range count that cannot partition the topic domain', () => {
    expect(() => prepareReplaySource({ ...scope, rangeCount: 4 }, [])).toThrow(replayError('INVALID_RANGE_COUNT'))
  })
})

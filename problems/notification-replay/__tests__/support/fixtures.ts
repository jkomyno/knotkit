import { splitmix32, uniformInt } from 'knotkit/prng'
import fixtures from '../../fixtures/replays.json'

export const fixtureUrl: URL = new URL('../../fixtures/replays.json', import.meta.url)
export const topicCount: number = fixtures.topicCount
export const rowsPerSource: number = fixtures.rowsPerSource
export const deliveryCap: bigint = BigInt(fixtures.deliveryCap)
export const rangeCounts: readonly number[] = [1, 10, 100, 1000]
export const rotationSeed = 2512

interface ExtraRows {
  readonly start: number
  readonly end: number
  readonly extra: number
}

interface LoadedFixture {
  readonly name: string
  readonly eventTopics: readonly number[]
  readonly subscriptionTopics: readonly number[]
}

interface Fixture {
  readonly name: string
  readonly load: (offset?: number) => LoadedFixture
}

function topicsWithExtraRows(extras: readonly ExtraRows[], offset: number): number[] {
  const topics = Array.from({ length: topicCount }, (_, topic) => (topic + offset) % topicCount)

  for (const { start, end, extra } of extras) {
    for (let topic = start; topic < end; topic += 1) {
      for (let row = 0; row < extra; row += 1) {
        topics.push((topic + offset) % topicCount)
      }
    }
  }

  return topics
}

export function loadFixtures(): Fixture[] {
  return fixtures.replays.map(({ name, events, subscriptions }) => ({
    name,
    load: (offset = 0) => ({
      name,
      eventTopics: topicsWithExtraRows(events, offset),
      subscriptionTopics: topicsWithExtraRows(subscriptions, offset),
    }),
  }))
}

export function loadRotatedFixtures(): LoadedFixture[] {
  const random = splitmix32(rotationSeed)

  return loadFixtures().flatMap((fixture) =>
    Array.from({ length: 8 }, () => fixture.load(uniformInt(random, topicCount))),
  )
}

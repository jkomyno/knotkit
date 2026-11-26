import { NotificationReplayInvalidInputError } from './errors'
import { createTopicCounts } from './injectables'
import type { FrequencyTableKind } from './injection'

/** The same immutable replay snapshot and dense topic IDs must be used by both sources. */
export interface ReplayScope {
  readonly snapshotId: string
  readonly topicCount: number
  readonly rangeCount: number
}

/** Exact statistics on frequencies within one topic range. */
export interface TopicRangeSummary {
  readonly rowCount: number
  readonly maxFrequency: number
  readonly sumOfSquares: bigint
}

/** Each entry covers one consecutive range. Earlier ranges receive any extra topics. */
export interface ReplaySummary {
  readonly scope: ReplayScope
  readonly ranges: readonly TopicRangeSummary[]
}

/** Prepared source data. The position in topics identifies a row, even when topics repeat. */
export interface ReplaySource {
  readonly summary: ReplaySummary
  readonly topics: readonly number[]
  /**
   * Read the exact frequency for a topic ID within the scope.
   * @throws {FrequencyTableInvalidInputError} INVALID_INDEX for an out-of-domain topic ID.
   */
  readonly count: (topic: number) => number
}

/**
 * Copy the input rows and build a summary in O(rows + topics) time with the default count table.
 * An empty topic domain uses one empty range.
 * @throws {NotificationReplayInvalidInputError} INVALID_RANGE_COUNT for a range count outside
 * [1, max(1, topicCount)] or a noninteger range count.
 * @throws {FrequencyTableInvalidInputError} INVALID_CAPACITY for an unsupported topic count,
 * INVALID_INDEX for an out-of-domain topic ID, or COUNT_OVERFLOW for too many rows.
 */
export function prepareReplaySource(
  { snapshotId, topicCount, rangeCount }: ReplayScope,
  topicIds: readonly number[],
  layout?: FrequencyTableKind,
): ReplaySource {
  if (!Number.isInteger(rangeCount) || rangeCount < 1 || rangeCount > Math.max(1, topicCount)) {
    throw new NotificationReplayInvalidInputError('INVALID_RANGE_COUNT', 'Range count must partition the topic domain')
  }

  const counts = createTopicCounts(topicCount, layout)
  const topics = Object.freeze(Array.from(topicIds))

  for (const topic of topics) {
    counts.add(topic)
  }

  const rangeWidth = Math.floor(topicCount / rangeCount)
  const extraTopics = topicCount % rangeCount
  const ranges: TopicRangeSummary[] = []

  let topic = 0

  for (let range = 0; range < rangeCount; range += 1) {
    const end = topic + rangeWidth + (range < extraTopics ? 1 : 0)

    let rowCount = 0
    let maxFrequency = 0
    let sumOfSquares = 0n

    for (; topic < end; topic += 1) {
      const frequency = counts.count(topic)

      rowCount += frequency
      maxFrequency = Math.max(maxFrequency, frequency)
      sumOfSquares += BigInt(frequency) ** 2n
    }

    ranges.push(Object.freeze({ rowCount, maxFrequency, sumOfSquares }))
  }

  const scope = Object.freeze({ snapshotId, topicCount, rangeCount })
  const summary = Object.freeze({ scope, ranges: Object.freeze(ranges) })

  return Object.freeze({ summary, topics, count: counts.count })
}

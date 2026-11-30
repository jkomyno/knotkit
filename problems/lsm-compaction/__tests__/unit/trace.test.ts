import { describe, expect, it } from 'bun:test'
import { COMPACTION_PRESETS } from 'src'
import { replayTrace } from 'src/trace'

describe('replayTrace', () => {
  it('counts input, flush and merge bytes separately when a key is overwritten in the buffer', () => {
    const result = replayTrace(COMPACTION_PRESETS['size-tiered'], { flushEntries: 2, fanout: 2 }, [
      {
        updates: [
          [1, 7],
          [1, 8],
        ],
        points: [1],
        ranges: [],
      },
      {
        updates: [
          [1, null],
          [2, 9],
        ],
        points: [1, 2],
        ranges: [[1, 3]],
      },
    ])

    expect(result.stats).toEqual({
      inputBytes: 32,
      flushedBytes: 23,
      compactedBytes: 14,
      pointQueries: 3,
      pointRunProbes: 3,
      rangeQueries: 1,
      rangeRunProbes: 1,
      storedBytes: 14,
    })
    expect(result.points).toEqual([8, undefined, 9])
    expect(result.ranges).toEqual([[[2, 9]]])
  })
})

import { describe, expect, it } from 'bun:test'
import { READ_FILTERS, replayReadPath } from 'src/read-path'
import { compactionTrace } from 'src/trace'

describe('replayReadPath', () => {
  const trace = compactionTrace('update-heavy')
  const oracle = new Map<number, number>()
  const expected = trace.flatMap(({ updates, points }) => {
    for (const [key, value] of updates) {
      if (value === null) {
        oracle.delete(key)
      } else {
        oracle.set(key, value)
      }
    }

    return points.map((key) => oracle.get(key))
  })

  it.each(READ_FILTERS)('reads the latest visible value with %s after flushes and compactions', (kind) => {
    const result = replayReadPath(kind, trace, () => 0)

    expect(result.values).toEqual(expected)
    expect(result.hits.queries).toBe(expected.filter((value) => value !== undefined).length)
    expect(result.example?.blockLookups).toBe(kind === 'none' ? result.example?.candidates : 0)
  })

  it.each(READ_FILTERS)('reads the tombstone before an older value with %s', (kind) => {
    const result = replayReadPath(
      kind,
      [
        { updates: [[2, 0]], points: [2], ranges: [] },
        { updates: [[2, null]], points: [2], ranges: [] },
      ],
      () => 0,
    )

    expect(result.values).toEqual([0, undefined])
    expect(result.misses).toEqual({ queries: 1, candidates: 1, blockLookups: 1 })
  })
})

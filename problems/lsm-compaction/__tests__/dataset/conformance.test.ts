import { layoutRows, sha256Hex } from 'knotkit/testing'
import { describe, expect, it } from 'bun:test'
import { COMPACTION_KINDS, COMPACTION_PRESETS } from 'src'
import { FANOUTS, FLUSH_ENTRIES, replayTrace } from 'src/trace'
import { loadFixtures } from '../support/fixtures'

const layouts = layoutRows(COMPACTION_KINDS, COMPACTION_PRESETS)

describe('replayTrace', () => {
  it('pins the workload inventory', async () => {
    const inventory = await Promise.all(
      loadFixtures().map(async ({ name, load }) => {
        const trace = load()

        return [name, trace.length, await sha256Hex(JSON.stringify(trace))]
      }),
    )

    expect(inventory).toEqual([
      ['insert-only', 97, '9cb52b3c6e60da939f990b83e4cd9f107165b3f8fbbaa72eb8474371c9b4e2f8'],
      ['update-heavy', 97, 'd166177831965c90a63039ddba8738b7191eb4e7679e523f56b6c17cc57adb91'],
    ])
  })

  it.each(loadFixtures())('replays the $name trace against an independent oracle', ({ load }) => {
    const trace = load()
    const reference = new Map<number, number>()
    const points: (number | undefined)[] = []
    const ranges: (readonly (readonly [number, number])[])[] = []

    for (const batch of trace) {
      for (const [key, value] of batch.updates) {
        if (value === null) {
          reference.delete(key)
        } else {
          reference.set(key, value)
        }
      }

      points.push(...batch.points.map((key) => reference.get(key)))
      const ordered = Array.from(reference).toSorted(([left], [right]) => left - right)

      ranges.push(...batch.ranges.map(([start, end]) => ordered.filter(([key]) => key >= start && key < end)))
    }

    for (const [, policy] of layouts) {
      for (const fanout of FANOUTS) {
        const actual = replayTrace(policy, { flushEntries: FLUSH_ENTRIES, fanout }, trace)

        expect(actual.points).toEqual(points)
        expect(actual.ranges).toEqual(ranges)
      }
    }
  })
})

import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'bun:test'
import { LIVENESS_SOLVERS, prepareControlFlow } from '../../src'
import { fixtureUrl, loadFixtures } from '../support/fixtures'

const expected = [
  { liveIn: [[0, 1, 2], [1], [2], [2]], liveOut: [[1, 2], [2], [2], []] },
  { liveIn: [[0, 2], [0, 1, 2], [0, 1], [2]], liveOut: [[0, 1, 2], [0, 1, 2], [0, 1, 2], []] },
]
describe('live-variable fixtures', () => {
  it('pins the two four-block programs and their four edges each', () => {
    expect(createHash('sha256').update(readFileSync(fixtureUrl)).digest('hex')).toBe(
      '3f1d33173bd637bc6892a9036d97d0f43f662d70a4e50e98c11c2ffdae79084e',
    )
    expect(
      loadFixtures().map((fixture) => {
        const blocks = fixture.load()

        return [fixture.name, blocks.length, blocks.reduce((n, b) => n + b.successors.length, 0)]
      }),
    ).toEqual([
      ['branch-and-join', 4, 4],
      ['loop-with-exit', 4, 4],
    ])
  })

  for (const [kind, solve] of Object.entries(LIVENESS_SOLVERS)) {
    it(`finds every expected live set (schedule = ${kind})`, () => {
      for (const [i, fixture] of loadFixtures().entries()) {
        const { liveIn, liveOut, evaluations } = solve(prepareControlFlow(fixture.load()))

        expect(evaluations).toBe((kind === 'full-sweep' ? [8, 12] : [4, 6])[i])
        expect(liveIn.map((set) => [...set])).toEqual(expected[i].liveIn)
        expect(liveOut.map((set) => [...set])).toEqual(expected[i].liveOut)
      }
    })
  }
})

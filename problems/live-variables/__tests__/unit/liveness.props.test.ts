import fc from 'fast-check'
import { describe, expect, it } from 'bun:test'
import { type BasicBlock, LIVENESS_SOLVERS, prepareControlFlow } from '../../src'

// A variable is live when a path reaches a use before any intervening definition.
// Stop revisiting blocks on a path for this variable: taking the same cycle again adds no uses.
function canReachUse(blocks: readonly BasicBlock[], starts: readonly number[], variable: number): boolean {
  const pending = [...starts]
  const visited = new Set<number>()

  while (pending.length) {
    const block = pending.pop()!

    if (visited.has(block)) {
      continue
    }

    visited.add(block)
    const { uses, defines, successors } = blocks[block]

    if (uses.includes(variable)) {
      return true
    }

    if (!defines.includes(variable)) {
      pending.push(...successors)
    }
  }

  return false
}

const variables = [0, 1, 31, 32, 65]
const block = fc.record({
  uses: fc.subarray(variables),
  defines: fc.subarray(variables),
  successors: fc.uniqueArray(fc.nat(7), { maxLength: 4 }),
})
describe.each(Object.entries(LIVENESS_SOLVERS))('%s', (_name, solve) => {
  it('agrees with path reachability before a definition at every entry and exit', () => {
    fc.assert(
      fc.property(fc.array(block, { maxLength: 8 }), (rows) => {
        const blocks = rows.map((row) => ({ ...row, successors: row.successors.filter((id) => id < rows.length) }))
        const result = solve(prepareControlFlow(blocks))

        expect(result.liveIn.map((set) => [...set])).toEqual(
          blocks.map((_, i) => variables.filter((v) => canReachUse(blocks, [i], v))),
        )
        expect(result.liveOut.map((set) => [...set])).toEqual(
          blocks.map((row) => variables.filter((v) => canReachUse(blocks, row.successors, v))),
        )
      }),
      { seed: 4613, numRuns: 250 },
    )
  })
})

import { LIVENESS_SOLVERS, prepareControlFlow } from '../problems/live-variables/src/index.ts'

// Eight independent flags: the four directed edges, two uses and two definitions.
const actions = Array.from({ length: 255 }, (_, i) => 'analyze mask ' + (i + 1))
export const liveVariables = Object.entries(LIVENESS_SOLVERS).map(([scenario, solve]) => ({
  pkg: 'live-variables',
  kinds: [],
  scenario,
  actions,
  depth: 1,
  model: 'LiveVariables',
  replay(history) {
    const mask = history[0] ?? 0
    const blocks = [0, 1].map((i) => ({
      uses: mask & (16 << i) ? [0] : [],
      defines: mask & (64 << i) ? [0] : [],
      successors: [0, 1].filter((j) => mask & (1 << (2 * i + j))),
    }))
    const { liveIn, liveOut } = solve(prepareControlFlow(blocks))

    return [liveIn.map((s) => s.has(0)), liveOut.map((s) => s.has(0))]
  },
}))

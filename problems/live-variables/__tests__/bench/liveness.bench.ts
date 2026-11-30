import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'
import { LIVENESS_SOLVERS, prepareControlFlow } from '../../src'
import { prefixedLoop } from '../support/fixtures'

const benchmark = benchmarkTest(test)

const sink = benchmarkSink()

for (const prefix of [0, 60, 252]) {
  const flow = prepareControlFlow(prefixedLoop(prefix))

  benchmark(`live variables (graph = loop with exit, blocks = ${flow.graph.vertexCount})`, async ({ bench }) => {
    await bench.compare(
      ...Object.entries(LIVENESS_SOLVERS).map(([name, solve]) => {
        const { evaluations } = solve(flow)

        return bench(`${name} (block evaluations = ${evaluations})`, () => {
          sink[0] = solve(flow).evaluations
        })
      }),
      { time: 200, warmupTime: 50 },
    )
  })
}

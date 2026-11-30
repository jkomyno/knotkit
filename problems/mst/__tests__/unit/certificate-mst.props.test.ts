import fc from 'fast-check'
import { splitmix32 } from 'knotkit/prng'
import { describe, test } from 'bun:test'
import { certificateMst, kruskalNaive } from 'src'
import { connectedGraphArb, toGraph } from './helpers/connected-graph'

const parametersArb = fc.record({
  density: fc.integer({ min: 1, max: 16 }),
  blocks: fc.array(fc.integer({ min: 1, max: 4 }), { minLength: 1, maxLength: 4 }),
  thresholds: fc.array(fc.integer({ min: 1, max: 4 }), { minLength: 1, maxLength: 4 }),
  seed: fc.integer(),
})

describe('certificateMst', () => {
  test('returns the reference weight for every choice of constants and schedule', () => {
    fc.assert(
      fc.property(connectedGraphArb, parametersArb, (generated, { density, blocks, thresholds, seed }) => {
        const graph = toGraph(generated)
        const parameters = {
          density,
          blocks: (depth: number) => blocks[Math.min(depth, blocks.length) - 1],
          portalThreshold: (depth: number) => thresholds[Math.min(depth, thresholds.length) - 1],
        }

        return certificateMst(graph, { random: splitmix32(seed), parameters }).weight === kruskalNaive(graph).weight
      }),
    )
  })
})

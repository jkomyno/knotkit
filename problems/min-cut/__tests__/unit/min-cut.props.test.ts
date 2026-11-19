import fc from 'fast-check'
import { test } from 'vitest'
import { splitmix32 } from '@knotkit/prng'
import {
  FailureProbability,
  TrialCount,
  DISJOINT_SET_PRESETS,
  type Graph,
  graphFromEdges,
  karger,
  kargerStein,
  type MinCutResult,
  estimateKargerTrials,
} from 'src'

function edgeArbitrary(vertexCount: number): fc.Arbitrary<readonly [number, number]> {
  return fc
    .tuple(fc.integer({ min: 0, max: vertexCount - 1 }), fc.integer({ min: 0, max: vertexCount - 2 }))
    .map(([u, compressedV]) => [u, compressedV >= u ? compressedV + 1 : compressedV] as const)
}

const connectedMultigraphArbitrary = fc.integer({ min: 2, max: 6 }).chain((vertexCount) =>
  fc.array(edgeArbitrary(vertexCount), { maxLength: 8 }).map((extraEdges) => {
    const spanningPath = Array.from({ length: vertexCount - 1 }, (_unused, vertex) => [vertex, vertex + 1] as const)

    return graphFromEdges(vertexCount, [...spanningPath, ...extraEdges])
  }),
)

/** Exact global minimum cut, fixing vertex 0 on the left to avoid complementary duplicates. */
function bruteForceMinCut(graph: Graph): number {
  const partitionCount = 2 ** (graph.vertexCount - 1)
  let minimum = Number.POSITIVE_INFINITY

  for (let mask = 1; mask < partitionCount; mask += 1) {
    let cutSize = 0

    for (let edge = 0; edge < graph.edgeCount; edge += 1) {
      const uIsRight = graph.edgeU[edge] === 0 ? false : (mask & (1 << (graph.edgeU[edge] - 1))) !== 0
      const vIsRight = graph.edgeV[edge] === 0 ? false : (mask & (1 << (graph.edgeV[edge] - 1))) !== 0

      if (uIsRight !== vIsRight) {
        cutSize += 1
      }
    }

    minimum = Math.min(minimum, cutSize)
  }

  return minimum
}

function isValidCut(graph: Graph, result: MinCutResult): boolean {
  const [left, right] = result.partitions

  if (left[0] !== 0 || left.length === 0 || right.length === 0) {
    return false
  }

  const allVertices = [...left, ...right].toSorted((a, b) => a - b)

  if (!allVertices.every((vertex, index) => vertex === index) || allVertices.length !== graph.vertexCount) {
    return false
  }

  const rightVertices = new Set(right)
  let crossingEdges = 0

  for (let edge = 0; edge < graph.edgeCount; edge += 1) {
    if (rightVertices.has(graph.edgeU[edge]) !== rightVertices.has(graph.edgeV[edge])) {
      crossingEdges += 1
    }
  }

  return crossingEdges === result.cutSize
}

describe('minimum-cut solvers against a brute-force oracle', () => {
  test('classic Karger finds the oracle cut within an explicit high-confidence budget across every layout', () => {
    fc.assert(
      fc.property(connectedMultigraphArbitrary, fc.integer(), (graph, seed) => {
        const expected = bruteForceMinCut(graph)
        const trials = estimateKargerTrials(graph.vertexCount, FailureProbability.make(1e-12))

        return Object.values(DISJOINT_SET_PRESETS).every((disjointSet) => {
          const result = karger(graph, { trials, random: splitmix32(seed), disjointSet })
          return result.cutSize === expected && isValidCut(graph, result)
        })
      }),
      { numRuns: 40 },
    )
  })

  test('Karger-Stein exact enumeration matches the oracle across every layout', () => {
    fc.assert(
      fc.property(connectedMultigraphArbitrary, fc.integer(), (graph, seed) => {
        const expected = bruteForceMinCut(graph)

        return Object.values(DISJOINT_SET_PRESETS).every((disjointSet) => {
          const result = kargerStein(graph, { trials: TrialCount.make(1), random: splitmix32(seed), disjointSet })
          return result.cutSize === expected && isValidCut(graph, result)
        })
      }),
      { numRuns: 40 },
    )
  })
})

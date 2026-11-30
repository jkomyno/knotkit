import { describe, expect, it } from 'bun:test'
import { splitmix32 } from 'knotkit/prng'
import {
  TrialCount,
  DISJOINT_SET_PRESETS,
  type Graph,
  graphFromEdges,
  karger,
  kargerStein,
  type MinCutResult,
} from 'src'

const TRIANGLE = graphFromEdges(3, [
  [0, 1],
  [1, 2],
  [2, 0],
])

const CYCLE_SEVEN = graphFromEdges(7, [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [4, 5],
  [5, 6],
  [6, 0],
])

function expectValidCut(graph: Graph, result: MinCutResult): void {
  const [left, right] = result.partitions
  const side = new Uint8Array(graph.vertexCount)

  expect(left[0]).toBe(0)
  expect([...left, ...right].toSorted((a, b) => a - b)).toEqual(
    Array.from({ length: graph.vertexCount }, (_unused, vertex) => vertex),
  )

  for (const vertex of right) {
    side[vertex] = 1
  }

  let crossingEdges = 0

  for (let edge = 0; edge < graph.edgeCount; edge += 1) {
    if (side[graph.edgeU[edge]] !== side[graph.edgeV[edge]]) {
      crossingEdges += 1
    }
  }

  expect(crossingEdges).toBe(result.cutSize)
}

describe('karger', () => {
  it('counts every parallel edge in a two-vertex cut', () => {
    const graph = graphFromEdges(2, [
      [0, 1],
      [0, 1],
      [0, 1],
    ])

    expect(karger(graph, { trials: TrialCount.make(3), random: splitmix32(1) })).toEqual<unknown>({
      cutSize: 3,
      partitions: [[0], [1]],
      trials: 3,
      discoveryTrial: 1,
    })
  })

  it('finds and materializes a valid cut without mutating the source graph', () => {
    const beforeU = TRIANGLE.edgeU.slice()
    const beforeV = TRIANGLE.edgeV.slice()
    const result = karger(TRIANGLE, { trials: TrialCount.make(8), random: splitmix32(42) })

    expect(result.cutSize).toBe(2)
    expectValidCut(TRIANGLE, result)
    expect(TRIANGLE.edgeU).toEqual(beforeU)
    expect(TRIANGLE.edgeV).toEqual(beforeV)
  })

  it('reports the first trial that discovers the best cut and keeps it on a tie', () => {
    const graph = graphFromEdges(4, [
      [0, 1],
      [1, 2],
      [2, 0],
      [2, 3],
    ])
    const edgeDraws = [3, 0, 0, 1, 2, 1]

    let drawIndex = 0
    const random = (): number => edgeDraws[drawIndex++] / 0x1_0000_0000
    const result = karger(graph, { trials: TrialCount.make(3), random })

    expect(result.cutSize).toBe(1)
    expect(result.partitions).toEqual([[0, 1, 2], [3]])
    expect(result.discoveryTrial).toBe(2)
  })
})

describe('kargerStein', () => {
  it('enumerates the exact minimum cut at six or fewer vertices', () => {
    const graph = graphFromEdges(6, [
      [0, 1],
      [1, 2],
      [2, 0],
      [3, 4],
      [4, 5],
      [5, 3],
      [2, 3],
    ])
    const result = kargerStein(graph, { trials: TrialCount.make(4), random: splitmix32(7) })

    expect(result).toEqual<unknown>({
      cutSize: 1,
      partitions: [
        [0, 1, 2],
        [3, 4, 5],
      ],
      trials: 4,
      discoveryTrial: 1,
    })
    expectValidCut(graph, result)
  })

  it('replays recursive contractions from the same seed', () => {
    const first = kargerStein(CYCLE_SEVEN, { trials: TrialCount.make(5), random: splitmix32(1234) })
    const replay = kargerStein(CYCLE_SEVEN, { trials: TrialCount.make(5), random: splitmix32(1234) })

    expect(replay).toEqual(first)
    expectValidCut(CYCLE_SEVEN, first)
  })
})

describe('solver validation and injection', () => {
  it.each([
    ['karger', karger],
    ['kargerStein', kargerStein],
  ] as const)('%s rejects graphs with fewer than two vertices', (_name, solve) => {
    expect(() => solve(graphFromEdges(1, []), { trials: TrialCount.make(1), random: splitmix32(0) })).toThrowError(
      expect.objectContaining({ _tag: 'InvalidInputError', code: 'TOO_FEW_VERTICES' }),
    )
  })

  it.each([
    ['karger', karger],
    ['kargerStein', kargerStein],
  ] as const)('%s rejects disconnected graphs', (_name, solve) => {
    const disconnected = graphFromEdges(4, [
      [0, 1],
      [2, 3],
    ])

    expect(() => solve(disconnected, { trials: TrialCount.make(1), random: splitmix32(0) })).toThrowError(
      expect.objectContaining({ _tag: 'InvalidInputError', code: 'DISCONNECTED_GRAPH' }),
    )
  })

  it.each([0, 1.5, 2 ** 53])('rejects invalid trial count %s at construction', (value) => {
    expect(() => TrialCount.make(value)).toThrowError(
      expect.objectContaining({ _tag: 'InvalidInputError', code: 'INVALID_TRIAL_COUNT' }),
    )
  })

  it('rejects structurally invalid graph objects at the solver boundary', () => {
    const invalid: Graph = {
      vertexCount: 2,
      edgeCount: 1,
      edgeU: Int32Array.of(0),
      edgeV: Int32Array.of(2),
    }

    expect(() => karger(invalid, { trials: TrialCount.make(1), random: splitmix32(0) })).toThrowError(
      expect.objectContaining({ code: 'INVALID_GRAPH' }),
    )
  })

  it.each(Object.entries(DISJOINT_SET_PRESETS))(
    'runs both algorithms over the %s disjoint set',
    (_name, disjointSet) => {
      expect(karger(TRIANGLE, { trials: TrialCount.make(3), random: splitmix32(9), disjointSet }).cutSize).toBe(2)
      expect(kargerStein(CYCLE_SEVEN, { trials: TrialCount.make(2), random: splitmix32(9), disjointSet }).cutSize).toBe(
        2,
      )
    },
  )
})

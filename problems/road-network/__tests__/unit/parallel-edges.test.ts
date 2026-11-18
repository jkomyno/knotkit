import type { RoadNetwork } from 'src'
import { countParallelEdges } from '../support/parallel-edges'

/** A network with the given vertex count and edge columns, built without per-vertex storage. */
function columns(vertexCount: number, edges: readonly (readonly [number, number])[]): RoadNetwork {
  return {
    vertexCount,
    sources: Int32Array.from(edges, ([source]) => source),
    targets: Int32Array.from(edges, ([, target]) => target),
    weights: new Float64Array(edges.length),
  }
}

describe('countParallelEdges', () => {
  it('counts each copy of an ordered pair past the first', () => {
    expect(
      countParallelEdges(
        columns(4, [
          [1, 2],
          [2, 1],
          [1, 2],
          [1, 2],
          [3, 1],
        ]),
      ),
    ).toBe(2)
  })

  it('keeps distinct pairs apart at a vertex count whose packed pair key exceeds the safe integer range', () => {
    const vertexCount = 2 ** 27

    expect(
      countParallelEdges(
        columns(vertexCount, [
          [2 ** 26, 3],
          [2 ** 26, 4],
        ]),
      ),
    ).toBe(0)
  })
})

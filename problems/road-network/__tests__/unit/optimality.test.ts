import { networkOf } from './helpers/networks'
import { distanceViolations } from '../support/optimality'

/** One edge `1 -> 2` of weight 5, with vertex 0 isolated. */
const SINGLE_EDGE = networkOf({ vertexTotal: 2, edges: [[1, 2, 5]] })

describe('distanceViolations', () => {
  it('accepts the true distances and parents', () => {
    expect(distanceViolations(SINGLE_EDGE, [1], Float64Array.of(Infinity, 0, 5), Int32Array.of(-1, -1, 1))).toEqual([])
  })

  it('rejects a parentless vertex that is not a source, even at distance zero', () => {
    const violations = distanceViolations(SINGLE_EDGE, [1], Float64Array.of(Infinity, 0, 0), Int32Array.of(-1, -1, -1))

    expect(violations).toHaveLength(1)
    expect(violations[0]).toMatch(/ends at vertex 2, which is not a source/)
  })

  it('rejects a chain that ends at a parentless vertex that is not a source', () => {
    const chain = networkOf({
      vertexTotal: 3,
      edges: [
        [1, 2, 5],
        [2, 3, 4],
      ],
    })

    const violations = distanceViolations(chain, [1], Float64Array.of(Infinity, 0, 0, 4), Int32Array.of(-1, -1, -1, 2))

    expect(violations.some((violation) => /not a source/.test(violation))).toBe(true)
  })

  it('rejects a parent the network holds no edge from', () => {
    const violations = distanceViolations(SINGLE_EDGE, [2], Float64Array.of(Infinity, 5, 0), Int32Array.of(-1, 2, -1))

    expect(violations).toHaveLength(1)
    expect(violations[0]).toMatch(/edge the network does not hold/)
  })

  it('sums the cheapest copy of a repeated parent edge', () => {
    const repeated = networkOf({
      vertexTotal: 2,
      edges: [
        [1, 2, 9],
        [1, 2, 4],
      ],
    })

    expect(distanceViolations(repeated, [1], Float64Array.of(Infinity, 0, 4), Int32Array.of(-1, -1, 1))).toEqual([])
  })
})

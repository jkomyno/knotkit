import { FIXTURE_CASES, fixtureSha256, readExpectedCut, readFixtureGraph } from '../support/fixtures'

describe('algorithms-hw3 fixtures', () => {
  it('vendors all 40 input/output pairs in numeric order', () => {
    expect(FIXTURE_CASES).toHaveLength(40)
    expect(FIXTURE_CASES.map(({ id }) => id)).toEqual(Array.from({ length: 40 }, (_unused, index) => index + 1))

    for (const fixture of FIXTURE_CASES) {
      expect(readExpectedCut(fixture)).toBeGreaterThan(0)
    }
  })

  it.each([
    {
      id: 1,
      vertices: 6,
      edges: 9,
      inputHash: 'e31064be3086b9941364dce5d9c69c3560e7d614d3848f88c4b2a3e81acb1ed1',
      outputHash: '53c234e5e8472b6ac51c1ae1cab3fe06fad053beb8ebfd8977b010655bfdd3c3',
    },
    {
      id: 20,
      vertices: 75,
      edges: 1_303,
      inputHash: '3b5f99313b8272aab494a968cf985f6a2ac105e699389ec12ca436dc24fdac1b',
      outputHash: 'e6c21e8d260fe71882debdb339d2402a2ca7648529bc2303f48649bce0380017',
    },
    {
      id: 40,
      vertices: 200,
      edges: 10_570,
      inputHash: '93315a5d10c907b4e9d226877c77a6343bdfea02a812ae243e170a7d252533ca',
      outputHash: '2a62cf402cd3396aa00f55f892f4545f308f74d01c8caa0f2837b1982f821595',
    },
  ])('pins fixture $id at its upstream bytes and graph shape', ({ id, vertices, edges, inputHash, outputHash }) => {
    const fixture = FIXTURE_CASES[id - 1]
    const graph = readFixtureGraph(fixture)

    expect(graph.vertexCount).toBe(vertices)
    expect(graph.edgeCount).toBe(edges)
    expect(fixtureSha256(fixture.inputName)).toBe(inputHash)
    expect(fixtureSha256(fixture.outputName)).toBe(outputHash)
  })
})

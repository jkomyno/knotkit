import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import { parseTsplib } from 'src'

const EUCLIDEAN = `NAME: square
TYPE: TSP
COMMENT: four corners
DIMENSION: 4
EDGE_WEIGHT_TYPE: EUC_2D
NODE_COORD_SECTION
1 0 0
2 10 0
3 10 10
4 0 10
EOF
`

const GEOGRAPHIC = `NAME : cruz\r\nTYPE : TSP\r\nDIMENSION : 3\r\nEDGE_WEIGHT_TYPE : GEO\r\nDISPLAY_DATA_TYPE: COORD_DISPLAY\r\nNODE_COORD_SECTION\r\n3 16.47 96.10\r\n1 16.47 94.44\r\n2 20.09 92.54\r\nEOF\r\n`

describe('parseTsplib', () => {
  it('decodes a Euclidean instance into a name, a rule, and points in vertex order', () => {
    expect(parseTsplib(EUCLIDEAN)).toEqual({
      name: 'square',
      distanceKind: 'euclidean',
      points: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
        { x: 0, y: 10 },
      ],
    })
  })

  it('accepts spaced header colons, CRLF line endings, and rows out of order', () => {
    expect(parseTsplib(GEOGRAPHIC)).toEqual({
      name: 'cruz',
      distanceKind: 'geographic',
      points: [
        { x: 16.47, y: 94.44 },
        { x: 20.09, y: 92.54 },
        { x: 16.47, y: 96.1 },
      ],
    })
  })

  it('reads scientific notation and negative coordinates', () => {
    const text = `NAME: drill
DIMENSION: 2
EDGE_WEIGHT_TYPE: EUC_2D
NODE_COORD_SECTION
1 0.00000e+00 -1.11630e+03
2 3.74520e+03 1.27580e+03
`

    expect(parseTsplib(text).points).toEqual([
      { x: 0, y: -1116.3 },
      { x: 3745.2, y: 1275.8 },
    ])
  })

  it.each([
    {
      reason: 'a missing NAME',
      text: 'DIMENSION: 1\nEDGE_WEIGHT_TYPE: EUC_2D\nNODE_COORD_SECTION\n1 0 0\n',
    },
    {
      reason: 'a missing DIMENSION',
      text: 'NAME: x\nEDGE_WEIGHT_TYPE: EUC_2D\nNODE_COORD_SECTION\n1 0 0\n',
    },
    {
      reason: 'a DIMENSION that disagrees with the rows',
      text: 'NAME: x\nDIMENSION: 3\nEDGE_WEIGHT_TYPE: EUC_2D\nNODE_COORD_SECTION\n1 0 0\n2 1 1\n',
    },
    {
      reason: 'an unsupported edge-weight type',
      text: 'NAME: x\nDIMENSION: 1\nEDGE_WEIGHT_TYPE: ATT\nNODE_COORD_SECTION\n1 0 0\n',
    },
    {
      reason: 'a coordinate row before the section',
      text: 'NAME: x\nDIMENSION: 1\nEDGE_WEIGHT_TYPE: EUC_2D\n1 0 0\n',
    },
    {
      reason: 'a duplicated vertex id',
      text: 'NAME: x\nDIMENSION: 2\nEDGE_WEIGHT_TYPE: EUC_2D\nNODE_COORD_SECTION\n1 0 0\n1 1 1\n',
    },
    {
      reason: 'a vertex id outside the dense range',
      text: 'NAME: x\nDIMENSION: 2\nEDGE_WEIGHT_TYPE: EUC_2D\nNODE_COORD_SECTION\n0 0 0\n1 1 1\n',
    },
    {
      reason: 'a row with only two tokens',
      text: 'NAME: x\nDIMENSION: 1\nEDGE_WEIGHT_TYPE: EUC_2D\nNODE_COORD_SECTION\n1 0\n',
    },
    {
      reason: 'a non-finite coordinate',
      text: 'NAME: x\nDIMENSION: 1\nEDGE_WEIGHT_TYPE: EUC_2D\nNODE_COORD_SECTION\n1 NaN 0\n',
    },
    {
      reason: 'an edge-weight type that Object.prototype carries',
      text: 'NAME: x\nDIMENSION: 1\nEDGE_WEIGHT_TYPE: toString\nNODE_COORD_SECTION\n1 0 0\n',
    },
    {
      reason: 'a second EDGE_WEIGHT_TYPE that would change every distance',
      text: 'NAME: x\nDIMENSION: 1\nEDGE_WEIGHT_TYPE: EUC_2D\nEDGE_WEIGHT_TYPE: GEO\nNODE_COORD_SECTION\n1 0 0\n',
    },
    {
      reason: 'a repeated NAME',
      text: 'NAME: x\nNAME: y\nDIMENSION: 1\nEDGE_WEIGHT_TYPE: EUC_2D\nNODE_COORD_SECTION\n1 0 0\n',
    },
    {
      reason: 'a repeated DIMENSION, even with the same value',
      text: 'NAME: x\nDIMENSION: 1\ndimension : 1\nEDGE_WEIGHT_TYPE: EUC_2D\nNODE_COORD_SECTION\n1 0 0\n',
    },
    {
      reason: 'a second NODE_COORD_SECTION',
      text: 'NAME: x\nDIMENSION: 2\nEDGE_WEIGHT_TYPE: EUC_2D\nNODE_COORD_SECTION\n1 0 0\nNODE_COORD_SECTION\n2 1 1\n',
    },
    {
      reason: 'a section header the decoder does not read',
      text: 'NAME: x\nDIMENSION: 1\nEDGE_WEIGHT_TYPE: EUC_2D\nNODE_COORD_SECTION\n1 0 0\nDISPLAY_DATA_SECTION\n1 5 5\n',
    },
  ])('rejects $reason with a parse failure', ({ text }) => {
    expect(() => parseTsplib(text)).toThrowError(
      expect.objectContaining({
        moduleName: '@knotkit/problem-metric-tsp',
        _tag: 'ParseError',
        code: 'PARSE_ERROR',
      }),
    )
  })

  it('accepts a repeated header the decoder does not read', () => {
    const text =
      'NAME: x\nCOMMENT: first\nCOMMENT: second\nDIMENSION: 1\nEDGE_WEIGHT_TYPE: EUC_2D\nNODE_COORD_SECTION\n1 0 0\n'

    expect(parseTsplib(text).points).toEqual([{ x: 0, y: 0 }])
  })

  it('names the offending line in its message', () => {
    expect(() =>
      parseTsplib('NAME: x\nDIMENSION: 1\nEDGE_WEIGHT_TYPE: EUC_2D\nNODE_COORD_SECTION\n1 0\n'),
    ).toThrowError(/Line 5 is not an "id x y" coordinate row/)
  })

  it('round-trips any dense coordinate set written in any row order', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(
          fc.record({ x: fc.integer({ min: -1_000, max: 1_000 }), y: fc.integer({ min: -1_000, max: 1_000 }) }),
          {
            minLength: 1,
            maxLength: 6,
            selector: (point) => `${point.x},${point.y}`,
          },
        ),
        (points) => {
          const rows = points.map((point, index) => `${index + 1} ${point.x} ${point.y}`)
          const rotated = [...rows.slice(1), ...rows.slice(0, 1)]
          const text = `NAME: generated\nDIMENSION: ${points.length}\nEDGE_WEIGHT_TYPE: EUC_2D\nNODE_COORD_SECTION\n${rotated.join('\n')}\nEOF\n`
          const parsed = parseTsplib(text)

          expect(parsed.name).toBe('generated')
          expect(parsed.distanceKind).toBe('euclidean')
          expect(parsed.points).toEqual(points)
        },
      ),
    )
  })

  it('keeps the upstream name of a vendored instance', () => {
    expect(parseTsplib('NAME : d493\nDIMENSION : 1\nEDGE_WEIGHT_TYPE : EUC_2D\nNODE_COORD_SECTION\n1 0 0\n').name).toBe(
      'd493',
    )
  })
})

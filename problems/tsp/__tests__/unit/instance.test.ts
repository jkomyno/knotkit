import { describe, expect, it } from 'bun:test'
import { TspInvalidInputError, TspParseError, parseTspInstance, tspInstance } from 'src'

const VALID_INSTANCE = `
COMMENT: square
EDGE_WEIGHT_TYPE: EUC_2D
DIMENSION: 4
TYPE: TSP
NAME: square
NODE_COORD_SECTION
4 0 10
2 10 0
1 0 0
3 10 10
EOF
`

describe('tspInstance', () => {
  it('copies and freezes finite points while preserving equal coordinates', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 2, y: 3 },
    ]
    const instance = tspInstance('equal-coordinate-cities', points)

    points[0].x = 100

    expect(instance).toEqual({
      kind: 'tsp-euc-2d',
      name: 'equal-coordinate-cities',
      points: [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 2, y: 3 },
      ],
    })
    expect(Object.isFrozen(instance)).toBe(true)
    expect(Object.isFrozen(instance.points)).toBe(true)
    expect(instance.points.every(Object.isFrozen)).toBe(true)
  })

  it.each([
    {
      label: 'blank name',
      name: '',
      points: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
        { x: 2, y: 2 },
      ],
      code: 'INVALID_INSTANCE',
    },
    {
      label: 'points that are not an array',
      name: 'not-an-array',
      points: 'nope',
      code: 'INVALID_INSTANCE',
    },
    {
      label: 'too few points',
      name: 'short',
      points: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
      code: 'TOO_FEW_POINTS',
    },
    {
      label: 'a non-finite coordinate',
      name: 'infinite',
      points: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
        { x: Number.POSITIVE_INFINITY, y: 2 },
      ],
      code: 'INVALID_INSTANCE',
    },
  ])('rejects a direct instance with $label as $code', ({ name, points, code }) => {
    expect(() => tspInstance(name, points as never)).toThrowError(
      expect.objectContaining({ moduleName: '@knotkit/problem-tsp', code }),
    )
    expect(() => tspInstance(name, points as never)).toThrow(TspInvalidInputError)
  })
})

describe('parseTspInstance', () => {
  it('parses headers by name and normalizes unordered one-based labels', () => {
    const instance = parseTspInstance(VALID_INSTANCE)

    expect(instance.name).toBe('square')
    expect(instance.points).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ])
  })

  it.each([
    [VALID_INSTANCE.replace('NAME: square\n', ''), 'missing header'],
    [VALID_INSTANCE.replace('TYPE: TSP', 'TYPE: ATSP'), 'unsupported type'],
    [VALID_INSTANCE.replace('EUC_2D', 'GEO'), 'unsupported distance'],
    [VALID_INSTANCE.replace('DIMENSION: 4', 'DIMENSION: 5'), 'missing label'],
    [VALID_INSTANCE.replace('4 0 10', '5 0 10'), 'out-of-range label'],
    [VALID_INSTANCE.replace('4 0 10', '3 0 10'), 'duplicate label'],
    [VALID_INSTANCE.replace('4 0 10', '4 Infinity 10'), 'non-finite coordinate'],
    [VALID_INSTANCE.replace('4 0 10', '4 0'), 'malformed row'],
    [VALID_INSTANCE.replace('EOF', ''), 'missing EOF'],
    [VALID_INSTANCE.replace('EOF', 'EOF\nunexpected'), 'content after EOF'],
    [VALID_INSTANCE.replace('NAME: square', 'NAME: square\nNAME: again'), 'duplicate header'],
  ])('rejects %s (%s)', (text) => {
    expect(() => parseTspInstance(text)).toThrowError(
      expect.objectContaining({ moduleName: '@knotkit/problem-tsp', _tag: 'ParseError', code: 'PARSE_ERROR' }),
    )
  })

  it('uses its package-specific parse error', () => {
    expect(() => parseTspInstance('')).toThrow(TspParseError)
  })
})

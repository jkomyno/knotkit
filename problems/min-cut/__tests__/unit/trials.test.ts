import { estimateKargerSteinTrials, estimateKargerTrials } from 'src'

describe('trial estimators', () => {
  it('uses the classic Karger success lower bound', () => {
    expect(estimateKargerTrials(2, 0.05)).toBe(1)
    expect(estimateKargerTrials(4, 0.05)).toBe(17)
  })

  it('uses the Karger-Stein harmonic-number success lower bound', () => {
    expect(estimateKargerSteinTrials(2, 0.05)).toBe(1)
    expect(estimateKargerSteinTrials(4, 0.05)).toBe(5)
  })

  it.each([0, 1])('rejects too-small vertex count %s', (vertexCount) => {
    expect(() => estimateKargerTrials(vertexCount, 0.05)).toThrowError(
      expect.objectContaining({ code: 'TOO_FEW_VERTICES' }),
    )
  })

  it.each([-1, 1.5, Number.NaN])('rejects malformed vertex count %s', (vertexCount) => {
    expect(() => estimateKargerTrials(vertexCount, 0.05)).toThrowError(
      expect.objectContaining({ code: 'INVALID_GRAPH' }),
    )
  })

  it.each([0, 1, -0.1, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects target failure probability %s',
    (probability) => {
      expect(() => estimateKargerSteinTrials(10, probability)).toThrowError(
        expect.objectContaining({ code: 'INVALID_FAILURE_PROBABILITY' }),
      )
    },
  )
})

import { describe, expect, it } from 'bun:test'
import { FailureProbability, estimateKargerSteinTrials, estimateKargerTrials } from 'src'

describe('trial estimators', () => {
  const target = FailureProbability.make(0.05)

  it('uses the classic Karger success lower bound', () => {
    expect(estimateKargerTrials(2, target)).toBe<unknown>(1)
    expect(estimateKargerTrials(4, target)).toBe<unknown>(17)
  })

  it('uses the Karger-Stein harmonic-number success lower bound', () => {
    expect(estimateKargerSteinTrials(2, target)).toBe<unknown>(1)
    expect(estimateKargerSteinTrials(4, target)).toBe<unknown>(5)
  })

  it.each([0, 1])('rejects too-small vertex count %s', (vertexCount) => {
    expect(() => estimateKargerTrials(vertexCount, target)).toThrowError(
      expect.objectContaining({ code: 'TOO_FEW_VERTICES' }),
    )
  })

  it.each([-1, 1.5, Number.NaN])('rejects malformed vertex count %s', (vertexCount) => {
    expect(() => estimateKargerTrials(vertexCount, target)).toThrowError(
      expect.objectContaining({ code: 'INVALID_GRAPH' }),
    )
  })

  it.each([0, 1, -0.1, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects target failure probability %s',
    (probability) => {
      expect(() => FailureProbability.make(probability)).toThrowError(
        expect.objectContaining({ code: 'INVALID_FAILURE_PROBABILITY' }),
      )
    },
  )
})

import { describe, expect, it } from 'bun:test'
import { compareEvidencePacking, evidenceWordCount } from '../../src/compare-evidence-packing'

describe('compareEvidencePacking', () => {
  it('counts source labels and skips a snippet that cannot fit whole', () => {
    const result = compareEvidencePacking(
      [
        { source: 'Release notes', text: 'long version explanation', relevance: 100 },
        { source: 'Setup', text: 'enable cache', relevance: 1 },
      ],
      new Set(['version', 'cache']),
      3,
    )

    expect(result).toEqual({
      ranked: '[Release notes] long',
      coverage: '[Setup] enable cache',
      density: '[Setup] enable cache',
    })
    expect(Object.values(result).map(evidenceWordCount)).toEqual([3, 3, 3])
  })

  it('keeps a higher-value singleton when the first density pick blocks it', () => {
    const result = compareEvidencePacking(
      [
        { source: 'Setup', text: 'enable the cache here', relevance: 5 },
        { source: 'Overview', text: 'cache', relevance: 3 },
      ],
      new Set(['cache']),
      5,
    )

    expect(result.density).toBe('[Setup] enable the cache here')
  })
})

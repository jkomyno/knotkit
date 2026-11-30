import { describe, expect, it } from 'bun:test'
import { createHash } from 'node:crypto'
import { hypergeometricDistribution } from 'knotkit/distribution'
import { loadFixtures } from '../support/fixtures'
import { measureSearch } from '../support/search-study'

describe.each(loadFixtures())('$name', ({ load }) => {
  it('replays the pinned candidate and topic inventory', () => {
    const pool = load()

    expect(pool.candidates).toHaveLength(384)
    expect(pool.topics).toHaveLength(384)
    expect(new Set(pool.topics).size).toBe(8)
    expect(pool.subsetSize).toBe(8)

    for (const candidate of pool.candidates) {
      expect(candidate.features).toHaveLength(16)
    }

    expect(createHash('sha256').update(JSON.stringify(pool)).digest('hex')).toBe(
      'e265a2a07702926f6ff980f136af0f61ebac748cff20dc2a6a885f66e7db8014',
    )
  })

  it('measures the quality and topic coverage trade-off at the same budget', () => {
    const pool = load()
    const measurements = measureSearch(pool)
    const top = measurements['top quality']
    const uniform = measurements.uniform
    const greedy = measurements['greedy determinant']
    const topicHits = hypergeometricDistribution({ populationSize: 384, successCount: 48, sampleSize: 8 })

    expect(top.topicCount).toBe(1)
    expect(greedy.topicCount).toBe(8)
    expect(uniform.topicCount).toBeCloseTo(8 * topicHits.survivalProbability(0), 1)
    expect(greedy.totalQuality).toBeGreaterThan(uniform.totalQuality)
    expect(greedy.totalQuality).toBeLessThan(top.totalQuality)
  })
})

import { describe, expect, test } from 'bun:test'
import { detectNearDuplicates } from 'src'
import { BAND_SETTINGS, measureBanding, PINNED_OPTIONS, prepareEvaluation } from '../support/curve'
import { loadFixtures } from '../support/fixtures'

describe.each(loadFixtures())('$name', ({ load }) => {
  test('replays the pinned text and planted-pair inventory', () => {
    const corpus = load()

    expect(corpus.documents).toHaveLength(400)
    expect(corpus.plantedPairs).toHaveLength(120)
    expect(corpus.digest).toBe('72f55be3f475821f')
    expect(load().text).toBe(corpus.text)
  })

  test('pins candidate work and recovers every exhaustive pair and group', () => {
    const { documents } = load()
    const exact = detectNearDuplicates(documents, { ...PINNED_OPTIONS, kind: 'exhaustive' })
    const banded = detectNearDuplicates(documents, { ...PINNED_OPTIONS, kind: 'locality-sensitive-hashing' })
    const prepared = prepareEvaluation(documents)
    const measurements = BAND_SETTINGS.map((settings) => measureBanding(prepared, settings))

    expect(exact.candidateCount).toBe(79_800)
    expect(exact.pairs).toHaveLength(62)
    expect(banded.candidateCount).toBe(77)
    expect(banded.pairs).toEqual(exact.pairs)
    expect(banded.groups).toEqual(exact.groups)
    expect(measurements.map(({ candidateCount }) => candidateCount)).toEqual([77, 101, 153])

    for (const measured of measurements) {
      expect(measured).toMatchObject({ pairs: exact.pairs, groups: exact.groups, recall: 1 })
      expect(measured.bins.reduce((total, bin) => total + bin.total, 0)).toBe(exact.candidateCount)
      expect(measured.bins.reduce((total, bin) => total + bin.candidates, 0)).toBe(measured.candidateCount)
    }
  })
})

import type { Demo, DemoResult } from '../../scripts/demos/types'
import { BAND_SETTINGS, PINNED_OPTIONS } from './__tests__/support/curve'
import { loadFixtures } from './__tests__/support/fixtures'
import { detectNearDuplicates } from './src'

const formatCount = new Intl.NumberFormat('en-US').format

function compareBands(bandCount: number, rowsPerBand: number): DemoResult {
  const { documents } = loadFixtures()[0].load()
  const exact = detectNearDuplicates(documents, { ...PINNED_OPTIONS, kind: 'exhaustive' })
  const banded = detectNearDuplicates(documents, {
    ...PINNED_OPTIONS,
    kind: 'locality-sensitive-hashing',
    bandCount,
    rowsPerBand,
  })
  const reference = new Set(exact.pairs.map(({ left, right }) => `${left}:${right}`))
  const matched = banded.pairs.filter(({ left, right }) => reference.has(`${left}:${right}`)).length
  const total = exact.pairs.length
  const pairs = `${formatCount(banded.candidateCount)} of ${formatCount(exact.candidateCount)} pairs`
  const methods = [
    { method: 'Exhaustive', matches: total, candidates: exact.candidateCount },
    { method: 'MinHash banding', matches: matched, candidates: banded.candidateCount },
  ]

  return {
    summary: [
      `MinHash banding scored ${pairs}.`,
      `${matched}/${total} reference matches recovered at Jaccard >= ${PINNED_OPTIONS.similarityThreshold}.`,
      `${documents.length} simulated documents | ${bandCount} bands x ${rowsPerBand} rows | MinHash seed ${PINNED_OPTIONS.seed}`,
    ],
    figures: [
      {
        id: 'matches-and-work',
        metrics: [
          { title: 'Matches found', unit: 'Reference matches found (%)', ticks: [0, 25, 50, 75, 100] },
          {
            title: 'Pairs scored',
            unit: 'Candidate pairs (log scale)',
            ticks: [10, 100, 1000, 10000, 100000],
            scale: 'log',
          },
        ],
        rows: methods.map(({ method, matches, candidates }) => ({
          method,
          values: [
            { value: (100 * matches) / total, label: `${matches}/${total}` },
            { value: candidates, label: formatCount(candidates) },
          ],
        })),
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Near-duplicate detection',
  context: 'MinHash finds document pairs worth comparing, then exact similarity checks which ones match.',
  build: () => compareBands(PINNED_OPTIONS.bandCount, PINNED_OPTIONS.rowsPerBand),
  choices: BAND_SETTINGS.map(({ bandCount, rowsPerBand }) => ({
    label: `${bandCount} bands x ${rowsPerBand} rows`,
    build: () => compareBands(bandCount, rowsPerBand),
  })),
}

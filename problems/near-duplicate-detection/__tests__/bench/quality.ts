import { BAND_SETTINGS, measureBanding, PINNED_OPTIONS, prepareEvaluation } from '../support/curve'
import { loadFixtures } from '../support/fixtures'

const { documents, plantedPairs, digest } = loadFixtures()[0].load()
const prepared = prepareEvaluation(documents)
const percent = (fraction: number): string => (100 * fraction).toFixed(2) + '%'

console.log(`${documents.length} documents, ${plantedPairs.length} planted pairs, XXH64 ${digest}`)
console.log(
  `Exhaustive scores ${prepared.baseline.candidateCount} pairs and verifies ${prepared.baseline.pairs.length} at Jaccard ≥ ${PINNED_OPTIONS.similarityThreshold}.`,
)

const measurements = BAND_SETTINGS.map((settings) => ({
  setting: `${settings.bandCount} × ${settings.rowsPerBand}`,
  ...measureBanding(prepared, settings),
}))
console.table(
  measurements.map(({ setting, candidateCount, pairs, recall }) => ({
    setting,
    candidates: candidateCount,
    verified: pairs.length,
    recall: percent(recall),
  })),
)

console.log('Expected rates average the curve over the exact Jaccard scores in each occupied bin.')
console.table(
  measurements.flatMap(({ setting, bins }) =>
    bins
      .filter(({ total }) => total > 0)
      .map(({ minimum, maximum, total, candidates, expectedRate }) => ({
        setting,
        Jaccard: `[${minimum.toFixed(1)}, ${maximum.toFixed(1)}${maximum === 1 ? ']' : ')'}`,
        pairs: total,
        candidates,
        measured: percent(candidates / total),
        expected: percent(expectedRate),
      })),
  ),
)

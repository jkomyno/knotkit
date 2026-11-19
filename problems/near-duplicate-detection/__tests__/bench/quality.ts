import {
  BAND_SETTINGS,
  binLabel,
  formatPercent,
  measureBanding,
  PINNED_OPTIONS,
  prepareEvaluation,
} from '../support/curve'
import { loadFixtures } from '../support/fixtures'

const { documents, plantedPairs, digest } = loadFixtures()[0].load()
const prepared = prepareEvaluation(documents)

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
    recall: formatPercent(recall),
  })),
)

console.log('Expected rates average the curve over the exact Jaccard scores in each occupied bin.')
console.table(
  measurements.flatMap(({ setting, bins }) =>
    bins
      .filter(({ total }) => total > 0)
      .map((bin) => ({
        setting,
        Jaccard: binLabel(bin),
        pairs: bin.total,
        candidates: bin.candidates,
        measured: formatPercent(bin.candidates / bin.total),
        expected: formatPercent(bin.expectedRate),
      })),
  ),
)

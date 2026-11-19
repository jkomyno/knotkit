import { type NearDuplicateDetectionResult, groupPairs } from '../../src/detect'
import { DISJOINT_SET_PRESETS } from '../../src/injectables'
import type { BandingOptions } from '../../src/options'
import { BAND_SETTINGS, measureBanding, prepareEvaluation } from './curve'
import { loadFixtures } from './fixtures'

type GroupedPairs = Pick<NearDuplicateDetectionResult, 'candidateCount' | 'groups' | 'pairs'>

interface RuntimeRecord {
  readonly digest: string
  readonly documents: number
  readonly plantedPairs: number
  readonly exhaustive: GroupedPairs
  readonly settings: readonly (GroupedPairs &
    BandingOptions & {
      readonly bins: readonly { readonly total: number; readonly candidates: number }[]
    })[]
}

/** Project the fixture result onto exact records for cross-engine comparison. */
export function runtimeRecord(): RuntimeRecord {
  const { digest, documents, plantedPairs } = loadFixtures()[0].load()
  const prepared = prepareEvaluation(documents)
  return {
    digest,
    documents: documents.length,
    plantedPairs: plantedPairs.length,
    exhaustive: {
      ...prepared.baseline,
      groups: groupPairs(documents.length, prepared.baseline.pairs, DISJOINT_SET_PRESETS.indexed),
    },
    settings: BAND_SETTINGS.map((setting) => {
      const { bandCount, rowsPerBand } = setting
      const { candidateCount, pairs, groups, bins } = measureBanding(prepared, setting)
      return {
        bandCount,
        rowsPerBand,
        candidateCount,
        pairs,
        groups,
        bins: bins.map(({ total, candidates }) => ({ total, candidates })),
      }
    }),
  }
}

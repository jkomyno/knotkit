import type { ReadClusteringLayout } from './cluster-reads'
import { minimizerWindow, rebuiltInvertedIndexMinimizerIndex } from './injectables'
import type { MinimizerIndexFactory } from './injection'
import {
  type MinimizerIndexKind,
  inlineSingletonMinimizerIndex,
  mapOfArraysMinimizerIndex,
  mapOfSetsMinimizerIndex,
} from './minimizer-index'

/**
 * Every minimizer index layout, keyed by the `kind` it reports and ordered as `MINIMIZER_INDEX_KINDS` orders them.
 * The property suite, the conformance suite, and the benchmark iterate this table through `layoutRows`, so adding a
 * layout here enrolls it everywhere at once.
 */
export const MINIMIZER_INDEX_LAYOUTS: Readonly<Record<MinimizerIndexKind, MinimizerIndexFactory>> = Object.freeze({
  'inline-singleton': inlineSingletonMinimizerIndex,
  'map-of-sets': mapOfSetsMinimizerIndex,
  'map-of-arrays': mapOfArraysMinimizerIndex,
  'rebuilt-inverted-index': rebuiltInvertedIndexMinimizerIndex,
})

/** One clustering layout per index kind, all scanning with the same deque, so a row changes the index and nothing else. */
export const READ_CLUSTERING_PRESETS: Readonly<Record<MinimizerIndexKind, ReadClusteringLayout>> = Object.freeze({
  'inline-singleton': Object.freeze({ createIndex: inlineSingletonMinimizerIndex, createWindow: minimizerWindow }),
  'map-of-sets': Object.freeze({ createIndex: mapOfSetsMinimizerIndex, createWindow: minimizerWindow }),
  'map-of-arrays': Object.freeze({ createIndex: mapOfArraysMinimizerIndex, createWindow: minimizerWindow }),
  'rebuilt-inverted-index': Object.freeze({
    createIndex: rebuiltInvertedIndexMinimizerIndex,
    createWindow: minimizerWindow,
  }),
})

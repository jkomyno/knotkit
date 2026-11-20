import { rebuiltInvertedIndexMinimizerIndex } from './injectables'
import type { MinimizerIndexFactory } from './injection'
import {
  type MinimizerIndexKind,
  inlineSingletonMinimizerIndex,
  mapOfArraysMinimizerIndex,
  mapOfSetsMinimizerIndex,
} from './minimizer-index'

/** Every minimizer index layout, keyed by the `kind` it reports and ordered as `MINIMIZER_INDEX_KINDS` orders them. */
export const __MINIMIZER_INDEX_LAYOUTS: Readonly<Record<MinimizerIndexKind, MinimizerIndexFactory>> = Object.freeze({
  'inline-singleton': inlineSingletonMinimizerIndex,
  'map-of-sets': mapOfSetsMinimizerIndex,
  'map-of-arrays': mapOfArraysMinimizerIndex,
  'rebuilt-inverted-index': rebuiltInvertedIndexMinimizerIndex,
})

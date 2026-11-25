import { augmentedRedBlackIntervalIndex } from './augmented-red-black-interval-index'
import type { IntervalIndexFactory, IntervalIndexKind } from './interval-index'
import { sortedArrayIntervalIndex } from './sorted-array-interval-index'

/**
 * Every interval index layout this package constructs, keyed by the `kind` it reports.
 *
 * Exported so a property test, a benchmark, or a `problems/*` preset can sweep every layout without naming one. A
 * caller building one index imports `augmentedRedBlackIntervalIndex` or `sortedArrayIntervalIndex` directly.
 */
export const __INTERVAL_INDEX_LAYOUTS: Readonly<Record<IntervalIndexKind, IntervalIndexFactory>> = Object.freeze({
  'augmented-red-black-tree': augmentedRedBlackIntervalIndex,
  'sorted-array': sortedArrayIntervalIndex,
})

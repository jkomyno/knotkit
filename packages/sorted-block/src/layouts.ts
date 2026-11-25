import { restartPointSortedBlock } from './restart-point-sorted-block'
import type { SortedBlockFactory, SortedBlockKind } from './sorted-block'

/**
 * Every block layout this package constructs, keyed by the `kind` it reports.
 *
 * Exported so a property test, a benchmark, or a `problems/*` preset can sweep every layout without naming one. A
 * caller building one block imports `restartPointSortedBlock` directly.
 */
export const __SORTED_BLOCK_LAYOUTS: Readonly<Record<SortedBlockKind, SortedBlockFactory>> = Object.freeze({
  'restart-point': restartPointSortedBlock,
})

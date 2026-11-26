import { bTreeOrderedMap } from './b-tree-ordered-map'
import { indexedSkipListOrderedMap } from './indexed-skip-list-ordered-map'
import type { OrderedMapFactory, OrderedMapKind } from './ordered-map'

/**
 * Every ordered map layout this package constructs, keyed by the `kind` it reports.
 *
 * Exported so a property test, a benchmark, or a `problems/*` preset can sweep every layout without naming one. A
 * caller building one map imports `bTreeOrderedMap` or `indexedSkipListOrderedMap` directly.
 */
export const __ORDERED_MAP_LAYOUTS: Readonly<Record<OrderedMapKind, OrderedMapFactory>> = Object.freeze({
  'b-tree': bTreeOrderedMap,
  'indexed-skip-list': indexedSkipListOrderedMap,
})

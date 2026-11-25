import { binaryFuse16StaticFilter } from './binary-fuse-16-static-filter'
import { binaryFuse8StaticFilter } from './binary-fuse-8-static-filter'
import type { StaticFilterFactory, StaticFilterKind } from './static-filter'

/**
 * Every filter layout this package constructs, keyed by the `kind` it reports.
 *
 * Exported so a property test, a benchmark, or a `problems/*` preset can sweep every layout without naming one. A
 * caller building one filter imports `binaryFuse8StaticFilter` or `binaryFuse16StaticFilter` directly.
 */
export const __STATIC_FILTER_LAYOUTS: Readonly<Record<StaticFilterKind, StaticFilterFactory>> = Object.freeze({
  'binary-fuse-8': binaryFuse8StaticFilter,
  'binary-fuse-16': binaryFuse16StaticFilter,
})

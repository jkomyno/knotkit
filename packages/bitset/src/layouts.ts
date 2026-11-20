import type { BitsetFactory, BitsetKind } from './bitset'
import { denseBitset } from './dense-bitset'
import { roaringBitset } from './roaring-bitset'

/**
 * Every container layout this package constructs, keyed by the `kind` it
 * reports.
 *
 * Exported so a caller, a test, or a benchmark can sweep every layout without
 * naming one, which is how the property suites prove the two containers agree.
 * `roaring` is first for the same reason it is first in `BITSET_KINDS`.
 */
export const __BITSET_LAYOUTS: Readonly<Record<BitsetKind, BitsetFactory>> = Object.freeze({
  roaring: roaringBitset,
  dense: denseBitset,
})

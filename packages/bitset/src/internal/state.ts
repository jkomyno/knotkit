import { type StateBridge, stateBridge } from '@knotkit/wire'

import type { BitsetKernel } from './kernel'

/** The state a factory attaches to the object it returns, for the package's own readers. */
export interface BitsetState {
  readonly kernel: BitsetKernel
}

/**
 * The package's one bridge from an interface object to the container it wraps.
 *
 * The public interface deliberately has no state-bearing member, so the
 * container-copy fast path, the cross-layout algebra, and the serializer reach
 * it through this bridge instead. Structural, not `instanceof`: a bitset from a
 * second copy of this package loaded into the same realm is still readable here.
 */
export const bitsetState: StateBridge<BitsetState> = stateBridge<BitsetState>('@knotkit/bitset/state@1')

import { type StateBridge, stateBridge } from 'knotkit/wire'

import type { BlockLayout } from './block'

/** The state a factory attaches to the block it returns, for the package's own serializer. */
export interface SortedBlockState {
  readonly layout: BlockLayout
}

/**
 * The package's one bridge from a block to the payload it wraps.
 *
 * The public interface deliberately carries no payload member, so `serializeSortedBlock` reads the validated bytes
 * through this bridge instead. Structural, not `instanceof`: a block from a second copy of this package loaded into the
 * same realm is still readable here.
 */
export const sortedBlockState: StateBridge<SortedBlockState> =
  stateBridge<SortedBlockState>('knotkit/sorted-block/state@1')

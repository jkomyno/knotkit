import type { BitsetFactory } from 'knotkit/bitset'
import type { DequeFactory } from 'knotkit/deque'
import type { GraphFactory } from 'knotkit/graph'

/** Storage for the CFG, the per-block variable sets and the pending block IDs. */
export interface LivenessStorage {
  readonly graph: GraphFactory
  readonly bitset: BitsetFactory
  readonly deque: DequeFactory
}

import { type StateBridge, stateBridge } from 'knotkit/wire'

import type { Fingerprints, FuseGeometry } from './fuse'

/** The state a factory attaches to the filter it returns, for the package's own serializer. */
export interface StaticFilterState {
  /** The XXH64 seed every key and probe is hashed under. */
  readonly seed: bigint
  /** The mixing seed of the construction attempt that peeled. */
  readonly attemptSeed: bigint
  readonly geometry: FuseGeometry
  readonly fingerprints: Fingerprints
}

/**
 * The package's one bridge from a filter to the fingerprints it wraps.
 *
 * The public interface deliberately carries no fingerprint member, so `serializeStaticFilter` reads the state through
 * this bridge instead. Structural, not `instanceof`: a filter from a second copy of this package loaded into the same
 * realm is still readable here.
 */
export const staticFilterState: StateBridge<StaticFilterState> = stateBridge<StaticFilterState>(
  'knotkit/static-filter/state@1',
)

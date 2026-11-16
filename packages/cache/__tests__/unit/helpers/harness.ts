import { layoutRows } from '@knotkit/testing'
import { type CacheFactory, type Clock, leastRecentlyUsedCache } from 'src'

/**
 * Every eviction policy built so far, as `[kind, factory]` rows labelled by
 * the same `kind` the cache reports.
 *
 * The literal table below gives way to the package's `CACHE_LAYOUTS` once
 * every policy exists, so a suite iterating these rows enrolls a new policy
 * without an edit.
 */
export const factories: readonly (readonly [kind: 'least-recently-used', create: CacheFactory])[] = layoutRows(
  ['least-recently-used'] as const,
  { 'least-recently-used': leastRecentlyUsedCache },
)

/** A {@link Clock} that reads whatever time the test last set. */
export interface ManualClock {
  readonly clock: Clock
  /** Set the time the next reading returns. */
  readonly setTime: (time: number) => void
}

/** Create a {@link ManualClock} that starts at `start`. */
export function manualClock(start = 0): ManualClock {
  let time = start
  return {
    clock: () => time,
    setTime: (next) => {
      time = next
    },
  }
}

/**
 * `captureError` captures a thrown error so the assertions that follow run
 * unconditionally. It lives in `@knotkit/testing`.
 */
export { captureError } from '@knotkit/testing'

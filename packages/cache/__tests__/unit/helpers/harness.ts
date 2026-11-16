import { type LayoutRows, layoutRows } from '@knotkit/testing'
import { expect } from 'vitest'
import { CACHE_KINDS, CACHE_LAYOUTS, type CacheFactory, type CacheKind, type Clock } from 'src'

/**
 * Every eviction policy, as `[kind, factory]` rows labelled by the same
 * `kind` the cache reports. Derived from the package's own tables, so a suite
 * iterating these rows enrolls a new policy without an edit.
 */
export const factories: LayoutRows<CacheKind, CacheFactory> = layoutRows(CACHE_KINDS, CACHE_LAYOUTS)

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

/** Matches a {@link CacheInvalidInputError} carrying `code`. */
export function invalidInput(code: string): unknown {
  return expect.objectContaining({ packageName: '@knotkit/cache', _tag: 'InvalidInputError', code })
}

/** A `weigh` option that weighs each entry by its numeric value. */
export const weighValue = (_key: unknown, value: number): number => value

/**
 * `captureError` captures a thrown error so the assertions that follow run
 * unconditionally. It lives in `@knotkit/testing`.
 */
export { captureError } from '@knotkit/testing'

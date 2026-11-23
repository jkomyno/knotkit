/**
 * A clock a test drives one reading at a time.
 *
 * Time-based code — a cache expiring an entry, a rate limit closing its window,
 * a deadline firing — decides by comparing two readings, so a test that waits
 * for a real clock is measuring the wall clock instead of the decision. Scripting
 * the reading states the decision directly: advance to the millisecond before
 * the boundary, assert the state, advance one more, assert again.
 */
export interface ScriptedClock {
  /**
   * The time source a Knotkit package reads: whole milliseconds on the script's
   * own scale. Hand it to the package's `Clock` option and the package never
   * calls `Date.now()` itself.
   */
  readonly clock: () => number
  /** Move the reading forward by `milliseconds`; a negative value scripts a backward step. O(1). */
  readonly advance: (milliseconds: number) => void
  /**
   * Replace the reading outright, below the current one included, which scripts
   * a backward clock step. O(1).
   */
  readonly set: (reading: number) => void
}

/**
 * Build a {@link ScriptedClock} at `initialReading`.
 *
 * Only differences between readings matter to the packages that read a clock, so
 * the scale is the test's: start at `0` and advance in the unit the package's
 * options are written in, which is milliseconds. A backward step is allowed
 * because a wall clock can move backwards and a monotonicity assumption that
 * only a real clock exercises is the one that breaks in production; `set` puts
 * the reading behind the current one on purpose.
 *
 * @param initialReading - The first reading, in whole milliseconds. Defaults to `0`.
 *
 * @example
 * ```ts
 * import { scriptedClock } from 'knotkit/testing'
 *
 * const time = scriptedClock()
 *
 * time.clock() // 0
 * time.advance(1_000)
 * time.clock() // 1000
 * time.set(999)
 * time.clock() // 999
 * ```
 */
export function scriptedClock(initialReading = 0): ScriptedClock {
  let reading = initialReading

  return {
    clock: (): number => reading,
    advance: (milliseconds: number): void => {
      reading += milliseconds
    },
    set: (next: number): void => {
      reading = next
    },
  }
}

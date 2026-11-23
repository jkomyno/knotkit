/** A clock a test drives one reading at a time. */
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

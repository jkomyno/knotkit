/** A random source a test drives one draw at a time, plus how many draws it gave out. */
export interface ScriptedRandomSource {
  /**
   * The source itself: a fraction in `[0, 1)`, the shape every Knotkit sampler
   * accepts. Past the end of the script it yields `0`, so an over-consuming
   * implementation keeps running and the assertion on {@link drawsConsumed}
   * reports the overrun instead of the test hanging.
   */
  readonly source: () => number
  /** Number of draws taken so far. O(1). */
  readonly drawsConsumed: () => number
}

const UINT32_RANGE = 0x1_0000_0000

/**
 * Build a {@link ScriptedRandomSource} from unsigned 32-bit draws.
 *
 * A sampler's arithmetic is a contract about *how many* draws it takes and in
 * what order, and a seeded generator cannot state that contract: it hides the
 * count inside a stream. Scripting the draws states it directly, so a test can
 * assert that a rejection-sampling path consumed exactly two draws, that a
 * weighted draw consumed one, or that a shuffle consumed n − 1.
 *
 * Each draw is divided by 2^32, matching the fraction `@knotkit/prng`'s
 * generators produce, so the same source feeds `@knotkit/sampling` unchanged.
 *
 * @param draws - The unsigned 32-bit draws to hand out, in order.
 *
 * @example
 * ```ts
 * import { scriptedRandomSource } from '@knotkit/testing'
 * import { weightedChoice } from '@knotkit/sampling'
 *
 * const scripted = scriptedRandomSource([0x8000_0000])
 * weightedChoice(scripted.source, ['a', 'b'], [1, 1]) // 'b'
 * scripted.drawsConsumed() // 1
 * ```
 */
export function scriptedRandomSource(draws: readonly number[]): ScriptedRandomSource {
  let index = 0

  return {
    source: (): number => {
      const draw = draws[index] ?? 0
      index += 1

      return draw / UINT32_RANGE
    },
    drawsConsumed: (): number => index,
  }
}

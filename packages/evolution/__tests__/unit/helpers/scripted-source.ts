import { scriptedRandomSource } from '@knotkit/testing'

/**
 * A random source driven by an exact list of unsigned 32-bit draws, the shape
 * `@knotkit/evolution`'s selectors consume. `@knotkit/testing`'s
 * `scriptedRandomSource` yields the same fractions and additionally counts its
 * draws; this wrapper keeps the source-only shape the suites here call with.
 */
export function sourceFromDraws(draws: readonly number[]): () => number {
  return scriptedRandomSource(draws).source
}

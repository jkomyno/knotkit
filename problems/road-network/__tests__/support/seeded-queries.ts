import { splitmix32, uniformInt } from '@knotkit/prng'

/**
 * The one seed this package draws every source, target, and pinned distance
 * from. A benchmark that timed a different pair would publish a number no suite
 * has recorded, so both the conformance suite and the benchmark import it.
 */
export const SEEDED_QUERY_SEED: number = 0x5eed

/**
 * Draw `count` source-target pairs over `1..vertexTotal` from `seed`.
 *
 * Shared by the conformance suite, which records what the seed produced, and
 * the benchmark, which replays one of those pairs. `uniformInt` rejects the
 * incomplete high end of the 32-bit range, so a label here is uniform rather
 * than uniform-plus-a-bias.
 */
export function seededQueries(seed: number, count: number, vertexTotal: number): Array<readonly [number, number]> {
  const random = splitmix32(seed)
  const queries: Array<readonly [number, number]> = []

  for (let index = 0; index < count; index += 1) {
    queries.push([uniformInt(random, vertexTotal) + 1, uniformInt(random, vertexTotal) + 1])
  }

  return queries
}

import { splitmix32, uniformInt } from '@knotkit/prng'

export const SEEDED_QUERY_SEED: number = 0x5eed

export function seededQueries(seed: number, count: number, vertexTotal: number): Array<readonly [number, number]> {
  const random = splitmix32(seed)
  const queries: Array<readonly [number, number]> = []

  for (let index = 0; index < count; index += 1) {
    queries.push([uniformInt(random, vertexTotal) + 1, uniformInt(random, vertexTotal) + 1])
  }

  return queries
}

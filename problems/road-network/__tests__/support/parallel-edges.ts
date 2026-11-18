import type { RoadNetwork } from 'src'

/**
 * How many edges repeat an ordered pair the columns already hold.
 *
 * Exists so the fixture inventory can prove the claim that excludes a layout
 * from the sweep, rather than asserting it by name. Packs each pair into one
 * 64-bit key, the source in the high 32 bits and the target in the low 32, so
 * two distinct pairs never share a key at any vertex count a graph addresses,
 * then sorts the keys and counts equal neighbours. `O(m log m)` time and
 * `O(m)` memory, with nothing allocated per vertex.
 */
export function countParallelEdges({ sources, targets }: RoadNetwork): number {
  const keys = new BigUint64Array(sources.length)

  for (let edge = 0; edge < sources.length; edge += 1) {
    keys[edge] = (BigInt(sources[edge]) << 32n) | BigInt(targets[edge])
  }

  keys.sort()
  let duplicates = 0

  for (let index = 1; index < keys.length; index += 1) {
    if (keys[index] === keys[index - 1]) {
      duplicates += 1
    }
  }

  return duplicates
}

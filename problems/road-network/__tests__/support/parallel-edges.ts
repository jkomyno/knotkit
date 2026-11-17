import type { RoadNetwork } from 'src'

/**
 * How many edges repeat an ordered pair the columns already hold.
 *
 * Exists so the fixture inventory can prove the claim that excludes a layout
 * from the sweep, rather than asserting it by name. Packs a pair into one
 * number by `source * vertexCount + target`, which stays a safe integer at
 * every size a graph addresses.
 */
export function countParallelEdges({ vertexCount, sources, targets }: RoadNetwork): number {
  const seen = new Set<number>()
  let duplicates = 0

  for (let edge = 0; edge < sources.length; edge += 1) {
    const key = sources[edge] * vertexCount + targets[edge]

    if (seen.has(key)) {
      duplicates += 1
    } else {
      seen.add(key)
    }
  }

  return duplicates
}

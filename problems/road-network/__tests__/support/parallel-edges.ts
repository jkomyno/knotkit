import type { RoadNetwork } from 'src'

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

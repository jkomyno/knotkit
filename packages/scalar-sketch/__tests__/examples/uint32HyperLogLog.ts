import { uint32HyperLogLog } from 'knotkit/scalar-sketch'

/** Shards count separately and merge by register maximum, so the 300 shared ids count once: 900 exact. */
export default function example(): number {
  const east = uint32HyperLogLog({ precision: 10, seed: 7n })
  const west = uint32HyperLogLog({ precision: 10, seed: 7n })

  for (let id = 0; id < 600; id += 1) {
    east.update(id)
    west.update(id + 300)
  }

  east.merge(west)
  return Math.round(east.estimate())
}

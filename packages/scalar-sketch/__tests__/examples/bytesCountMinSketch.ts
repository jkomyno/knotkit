import { bytesCountMinSketch } from 'knotkit/scalar-sketch'

/** Count byte keys by value: a new array with the same bytes hits the same counters. */
export default function example(): number {
  const counts = bytesCountMinSketch({ seed: 7n })

  counts.update(new Uint8Array([0x0a, 0x0b]), 5)
  return counts.estimate(new Uint8Array([0x0a, 0x0b]))
}

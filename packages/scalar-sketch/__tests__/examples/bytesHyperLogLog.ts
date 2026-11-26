import { bytesHyperLogLog } from 'knotkit/scalar-sketch'

/** Distinct byte payloads: two equal arrays count once, whatever object holds them. */
export default function example(): number {
  const payloads = bytesHyperLogLog({ seed: 7n })

  payloads.update(new Uint8Array([1, 2, 3]))
  payloads.update(new Uint8Array([1, 2, 3]))
  payloads.update(new Uint8Array([4, 5]))
  return Math.round(payloads.estimate())
}

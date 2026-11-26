import { uint64HyperLogLog } from 'knotkit/scalar-sketch'

/** 100 distinct 64-bit ids as exact bigints, in 256 registers; `relativeStandardError` is 1.04 / sqrt(256). */
export default function example(): { estimate: number; relativeStandardError: number } {
  const sessions = uint64HyperLogLog({ precision: 8, seed: 7n })

  for (let id = 0n; id < 100n; id += 1n) {
    sessions.update(id << 40n)
  }

  return { estimate: Math.round(sessions.estimate()), relativeStandardError: sessions.relativeStandardError }
}

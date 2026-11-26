import { uint64CountMinSketch } from 'knotkit/scalar-sketch'

/** Frequencies of 64-bit ids as exact bigints; the shape comes from `epsilon` and `confidence`. */
export default function example(): { width: number; depth: number; estimate: number } {
  const counts = uint64CountMinSketch({ epsilon: 0.001, confidence: 0.999, seed: 7n })

  counts.update(9_007_199_254_740_993n, 7)
  return { width: counts.width, depth: counts.depth, estimate: counts.estimate(9_007_199_254_740_993n) }
}

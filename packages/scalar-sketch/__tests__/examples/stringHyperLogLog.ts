import { stringHyperLogLog } from 'knotkit/scalar-sketch'

/** Count 1,000 distinct visitors seen twice each in fixed memory; repeats do not inflate the estimate. */
export default function example(): { registerCount: number; estimate: number } {
  const visitors = stringHyperLogLog({ precision: 12, seed: 7n })

  for (let visit = 0; visit < 2_000; visit += 1) {
    visitors.update(`visitor-${String(visit % 1_000)}`)
  }

  return { registerCount: visitors.registerCount, estimate: Math.round(visitors.estimate()) }
}

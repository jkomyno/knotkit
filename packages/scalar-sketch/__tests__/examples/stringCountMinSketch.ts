import { stringCountMinSketch } from 'knotkit/scalar-sketch'

/** Approximate frequencies in fixed memory; an estimate never undercounts. */
export default function example(): { search: number; checkout: number; totalWeight: number } {
  const events = stringCountMinSketch({ epsilon: 0.01, confidence: 0.99, seed: 7n })

  events.update('search', 40)
  events.update('checkout', 3)
  events.update('search')
  return { search: events.estimate('search'), checkout: events.estimate('checkout'), totalWeight: events.totalWeight }
}

import { splitmix32 } from '@knotkit/prng'
import { GAIN_HEAP_PRESETS, greedyAllocation, lazyGreedyAllocation, stochasticGreedyAllocation } from '../../src/index'
import { budgets, loadFixtures } from '../support/instances'

/** Value and oracle cost of each solver on every fixture, with stochastic greedy over 20 seeds. */
const seeds = 20
const rows = loadFixtures().flatMap((fixture) => {
  const instance = fixture.load()
  return budgets.map((budget) => {
    const greedy = greedyAllocation(instance, budget)
    const lazy = lazyGreedyAllocation(GAIN_HEAP_PRESETS.binary)(instance, budget)
    const stochastic = Array.from({ length: seeds }, (_, seed) =>
      stochasticGreedyAllocation(splitmix32(seed))(instance, budget),
    )
    const ratios = stochastic.map((run) => run.value / greedy.value)
    return {
      instance: fixture.name,
      budget,
      'greedy value': greedy.value.toFixed(3),
      'greedy evaluations': greedy.evaluations,
      'lazy evaluations': lazy.evaluations,
      'stochastic evaluations (mean)': Math.round(stochastic.reduce((sum, run) => sum + run.evaluations, 0) / seeds),
      'stochastic / greedy (min)': Math.min(...ratios).toFixed(4),
      'stochastic / greedy (mean)': (ratios.reduce((sum, ratio) => sum + ratio, 0) / seeds).toFixed(4),
    }
  })
})
console.table(rows)

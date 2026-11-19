import { splitmix32 } from '@knotkit/prng'
import {
  GAIN_HEAP_PRESETS,
  IterationLimit,
  branchAndBoundAllocation,
  greedyAllocation,
  lazyGreedyAllocation,
  relaxationBound,
  stochasticGreedyAllocation,
} from '../../src/index'
import { budgets, exactBudgets, loadExactFixtures, loadFixtures } from '../support/instances'

/**
 * Value and oracle cost of each solver on every fixture, with stochastic greedy over 20 seeds and greedy divided by
 * the relaxation bound; then the exact search on the saturating family.
 */
const iterations = IterationLimit.make(2000)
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
    const bound = relaxationBound(instance, budget, { iterations })
    return {
      instance: fixture.name,
      budget,
      'greedy value': greedy.value.toFixed(3),
      'greedy evaluations': greedy.evaluations,
      'lazy evaluations': lazy.evaluations,
      'stochastic evaluations (mean)': Math.round(stochastic.reduce((sum, run) => sum + run.evaluations, 0) / seeds),
      'stochastic / greedy (min)': Math.min(...ratios).toFixed(4),
      'stochastic / greedy (mean)': (ratios.reduce((sum, ratio) => sum + ratio, 0) / seeds).toFixed(4),
      'relaxation bound': bound.upperBound.toFixed(3),
      'greedy / bound': (greedy.value / bound.upperBound).toFixed(4),
    }
  })
})
console.table(rows)

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

const exactInstances = loadExactFixtures().map((fixture) => fixture.load())
const solve = branchAndBoundAllocation()
console.table(
  exactBudgets.map((budget) => {
    const runs = exactInstances.map((instance) => {
      const exact = solve(instance, budget)
      return {
        exact,
        greedy: greedyAllocation(instance, budget).value,
        bound: relaxationBound(instance, budget, { iterations }).upperBound,
      }
    })
    const nodes = runs.map((run) => run.exact.nodes)
    const tightness = runs.map((run) => run.exact.value / run.bound)
    return {
      budget,
      instances: runs.length,
      proved: runs.filter((run) => run.exact.optimal).length,
      'greedy proved optimal': runs.filter((run) => run.exact.optimal && run.greedy >= run.exact.value * (1 - 1e-9))
        .length,
      'nodes (median)': median(nodes),
      'nodes (max)': Math.max(...nodes),
      'evaluations (mean)': Math.round(runs.reduce((sum, run) => sum + run.exact.evaluations, 0) / runs.length),
      'optimum / bound (min)': Math.min(...tightness).toFixed(4),
    }
  }),
)

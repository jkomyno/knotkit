import assert from 'node:assert/strict'
import {
  Budget,
  INSTANCE_GRAPH_PRESETS,
  IterationLimit,
  NodeLimit,
  RelativeTolerance,
  branchAndBoundAllocation,
  budgetAllocationInstance,
} from '../problems/budget-allocation/src/index.ts'

const budgets = [0, 1, 2, 3, 4].map(Budget.make)

export const budgetAllocation = Object.entries(INSTANCE_GRAPH_PRESETS).flatMap(([layout, createGraph]) =>
  [1, 3, 32].map((limit) => {
    const solve = branchAndBoundAllocation({
      nodeLimit: NodeLimit.make(limit),
      iterations: IterationLimit.make(1),
      tolerance: RelativeTolerance.make(0),
    })

    return {
      pkg: 'budget-allocation',
      kinds: [],
      scenario: `${layout}/node-limit-${limit}`,
      model: 'BudgetAllocation',
      constants: `NodeLimit = ${limit}`,
      actions: ['add a customer to the first specialist', 'add a customer to the second specialist'],
      depth: 2,
      replay(history) {
        const specialists = [1, 2, ...history]
        const edges = specialists.flatMap((channel, customer) => [
          [0, customer, 1 / 2],
          [channel, customer, 7 / 8],
        ])
        const instance = budgetAllocationInstance(
          { channelCount: 3, customerCount: specialists.length, bounds: [2, 1, 1], edges },
          createGraph,
        )

        return budgets.map((budget) => {
          const { units, value, upperBound, optimal, nodes } = solve(instance, budget)
          const score = value * 32
          // Every feasible score lies on this grid. Rounding the bound down preserves the exact comparison.
          const upper = Math.floor(upperBound * 32)

          assert.ok(Number.isSafeInteger(score) && Number.isSafeInteger(upper))
          return [Array.from(units), score, upper, optimal, nodes]
        })
      },
    }
  }),
)

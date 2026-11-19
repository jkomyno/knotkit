import fc from 'fast-check'
import {
  Budget,
  IterationLimit,
  NodeLimit,
  RelativeTolerance,
  type BudgetAllocationSpec,
  INSTANCE_GRAPH_PRESETS,
  allocationValue,
  branchAndBoundAllocation,
  budgetAllocationInstance,
  greedyAllocation,
  relaxationBound,
} from 'src'
import { simulateInstance } from '../support/instances'
import { referenceOptimum, referenceValue } from '../support/oracle'
import { tinySpec } from '../support/specs'

const csr = INSTANCE_GRAPH_PRESETS['compressed-sparse-row']
const graphs = Object.entries(INSTANCE_GRAPH_PRESETS)
const exact = branchAndBoundAllocation()

/** One broad channel reaching every customer at ½, and two narrow channels each reaching half of them at 0.9. */
function broadAndNarrow(half: number): BudgetAllocationSpec {
  const edges: [number, number, number][] = []
  for (let customer = 0; customer < 2 * half; customer += 1) {
    edges.push([0, customer, 0.5], [customer < half ? 1 : 2, customer, 0.9])
  }
  return { channelCount: 3, customerCount: 2 * half, bounds: [2, 1, 1], edges }
}

/** Instances in which every customer hears from exactly one channel, so the objective is separable. */
const separableSpec: fc.Arbitrary<BudgetAllocationSpec> = fc
  .record({
    bounds: fc.array(fc.integer({ min: 0, max: 4 }), { minLength: 2, maxLength: 10 }),
    customers: fc.array(fc.tuple(fc.nat(), fc.integer({ min: 1, max: 16 })), { maxLength: 40 }),
  })
  .map(({ bounds, customers }) => ({
    channelCount: bounds.length,
    customerCount: customers.length,
    bounds,
    edges: customers.map(
      ([channel, sixteenths], customer) => [channel % bounds.length, customer, sixteenths / 16] as const,
    ),
  }))

describe('relaxationBound', () => {
  it.each(graphs)('is at least the enumerated optimum (%s)', (_name, createGraph) => {
    fc.assert(
      fc.property(
        tinySpec,
        fc.integer({ min: 0, max: 6 }).map(Budget.make),
        fc.integer({ min: 1, max: 40 }).map(IterationLimit.make),
        (spec, budget, iterations) => {
          const bound = relaxationBound(budgetAllocationInstance(spec, createGraph), budget, { iterations })
          expect(bound.upperBound).toBeGreaterThanOrEqual(referenceOptimum(spec, budget) * (1 - 1e-12))
          expect(bound.value).toBeLessThanOrEqual(bound.upperBound + 1e-9)
          expect(bound.point.reduce((total, units) => total + units, 0)).toBeLessThanOrEqual(budget + 1e-9)
        },
      ),
      { seed: 20261119, numRuns: 300 },
    )
  })

  it('caps a customer reached with certainty at one', () => {
    const spec: BudgetAllocationSpec = {
      channelCount: 2,
      customerCount: 2,
      bounds: [3, 3],
      edges: [
        [0, 0, 1],
        [1, 0, 1],
        [1, 1, 0.5],
      ],
    }
    const bound = relaxationBound(budgetAllocationInstance(spec, csr), Budget.make(3))
    expect(bound.upperBound).toBeGreaterThanOrEqual(referenceOptimum(spec, 3) - 1e-9)
    expect(bound.upperBound).toBeLessThanOrEqual(2)
  })

  it('stays above a feasible value when the sums lose small terms', () => {
    const spec: BudgetAllocationSpec = {
      channelCount: 3,
      customerCount: 3,
      bounds: [1, 1, 1],
      edges: [
        [0, 2, 1],
        [1, 0, 2 ** -53],
        [2, 1, 2 ** -53],
      ],
    }
    const instance = budgetAllocationInstance(spec, csr)
    expect(relaxationBound(instance, Budget.make(3)).upperBound).toBeGreaterThanOrEqual(
      allocationValue(instance, [1, 1, 1]),
    )
  })

  it('is tight when one channel takes the whole budget', () => {
    const spec: BudgetAllocationSpec = {
      channelCount: 1,
      customerCount: 2,
      bounds: [4],
      edges: [
        [0, 0, 0.25],
        [0, 1, 0.5],
      ],
    }
    expect(relaxationBound(budgetAllocationInstance(spec, csr), Budget.make(3)).upperBound).toBeCloseTo(
      referenceValue(spec, [3]),
      9,
    )
  })
})

describe('branchAndBoundAllocation', () => {
  it.each(graphs)('finds the enumerated optimum and proves it (%s)', (_name, createGraph) => {
    fc.assert(
      fc.property(tinySpec, fc.integer({ min: 0, max: 6 }).map(Budget.make), (spec, budget) => {
        const result = exact(budgetAllocationInstance(spec, createGraph), budget)
        const optimum = referenceOptimum(spec, budget)
        expect(result.optimal).toBe(true)
        expect(result.value).toBeCloseTo(optimum, 9)
        expect(result.upperBound).toBeGreaterThanOrEqual(optimum * (1 - 1e-12))
        expect(result.value).toBeCloseTo(referenceValue(spec, result.units), 12)
        expect(Array.from(result.units).every((units, channel) => units <= spec.bounds[channel])).toBe(true)
        expect(result.picks.length).toBe(result.units.reduce((total, units) => total + units, 0))
        expect(result.picks.length).toBeLessThanOrEqual(budget)
      }),
      { seed: 20261119, numRuns: 300 },
    )
  })

  it('finds the two narrow channels that greedy passes over for the broad one', () => {
    const budget = Budget.make(2)
    const instance = budgetAllocationInstance(broadAndNarrow(10), csr)
    expect(greedyAllocation(instance, budget).value).toBeCloseTo(15, 12)
    const result = exact(instance, budget)
    expect([result.optimal, Array.from(result.units)]).toEqual([true, [0, 1, 1]])
    expect(result.value).toBeCloseTo(18, 12)
  })

  it('keeps the tolerance relative when the optimum is below one', () => {
    const spec: BudgetAllocationSpec = {
      channelCount: 3,
      customerCount: 2,
      bounds: [2, 1, 1],
      edges: [
        [0, 0, 0.1],
        [0, 1, 0.1],
        [1, 0, 0.199],
        [2, 1, 0.199],
      ],
    }
    const result = branchAndBoundAllocation({ tolerance: RelativeTolerance.make(0.02) })(
      budgetAllocationInstance(spec, csr),
      Budget.make(2),
    )
    expect(result.value).toBeGreaterThanOrEqual(referenceOptimum(spec, 2) / 1.02)
    expect(result.upperBound).toBeLessThanOrEqual(result.value * 1.02)
  })

  it('never loosens its bound by searching more nodes', () => {
    const spec: BudgetAllocationSpec = {
      channelCount: 3,
      customerCount: 2,
      bounds: [2, 2, 2],
      edges: [
        [0, 0, 0.5],
        [1, 1, 1],
        [2, 0, 0.75],
      ],
    }
    const instance = budgetAllocationInstance(spec, csr)
    const iterations = IterationLimit.make(1)
    const budget = Budget.make(4)
    const bounds = [1, 2, 3, 4].map(
      (limit) =>
        branchAndBoundAllocation({ nodeLimit: NodeLimit.make(limit), iterations })(instance, budget).upperBound,
    )
    expect(bounds).toEqual(bounds.toSorted((a, b) => b - a))
    expect(bounds.at(-1)).toBeGreaterThanOrEqual(referenceOptimum(spec, 4) - 1e-12)
  })

  it('reports greedy’s spending order when greedy is optimal', () => {
    const spec: BudgetAllocationSpec = {
      channelCount: 2,
      customerCount: 2,
      bounds: [1, 1],
      edges: [
        [0, 0, 0.15],
        [1, 1, 0.9],
      ],
    }
    const budget = Budget.make(2)
    const instance = budgetAllocationInstance(spec, csr)
    expect(Array.from(exact(instance, budget).picks)).toEqual(Array.from(greedyAllocation(instance, budget).picks))
  })

  it('agrees with greedy when no two channels share a customer', () => {
    fc.assert(
      fc.property(separableSpec, fc.integer({ min: 0, max: 20 }).map(Budget.make), (spec, budget) => {
        const instance = budgetAllocationInstance(spec, csr)
        const result = exact(instance, budget)
        expect(result.optimal).toBe(true)
        expect(result.value).toBeCloseTo(greedyAllocation(instance, budget).value, 9)
      }),
      { seed: 20261119, numRuns: 100 },
    )
  })

  it('reports a valid open bound when the node limit stops the search', () => {
    const spec = simulateInstance(
      { name: 'limited', channelCount: 16, customerCount: 160, degree: { min: 3, max: 15 }, bound: { min: 1, max: 3 } },
      { steps: 10, denominator: 10 },
      20261119,
    )
    const budget = Budget.make(8)
    const instance = budgetAllocationInstance(spec, csr)
    const limited = branchAndBoundAllocation({ nodeLimit: NodeLimit.make(3) })(instance, budget)
    const full = exact(instance, budget)
    expect([limited.optimal, limited.nodes, full.optimal]).toEqual([false, 3, true])
    expect(limited.value).toBeGreaterThanOrEqual(greedyAllocation(instance, budget).value)
    expect(limited.upperBound).toBeGreaterThanOrEqual(full.value)
    expect(full.upperBound).toBeLessThanOrEqual(limited.upperBound)
  })
})

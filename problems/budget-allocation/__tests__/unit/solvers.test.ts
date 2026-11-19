import { splitmix32 } from '@knotkit/prng'
import { layoutRows } from '@knotkit/testing'
import fc from 'fast-check'
import {
  type BudgetAllocationSpec,
  GAIN_HEAP_PRESETS,
  INSTANCE_GRAPH_PRESETS,
  allocationValue,
  budgetAllocationInstance,
  greedyAllocation,
  lazyGreedyAllocation,
  stochasticGreedyAllocation,
  stochasticGreedySampleSize,
} from 'src'
import { greedyGuarantee, referenceOptimum, referenceStochasticGreedy, referenceValue } from '../support/oracle'

const csr = INSTANCE_GRAPH_PRESETS['compressed-sparse-row']
const graphs = Object.entries(INSTANCE_GRAPH_PRESETS)
const heaps = Object.entries(GAIN_HEAP_PRESETS)

/** Tiny instances with dyadic probabilities, so ties between channels are exact. */
const tinySpec: fc.Arbitrary<BudgetAllocationSpec> = fc
  .record({ channelCount: fc.integer({ min: 1, max: 4 }), customerCount: fc.integer({ min: 0, max: 4 }) })
  .chain(({ channelCount, customerCount }) =>
    fc.record({
      channelCount: fc.constant(channelCount),
      customerCount: fc.constant(customerCount),
      bounds: fc.array(fc.integer({ min: 0, max: 3 }), { minLength: channelCount, maxLength: channelCount }),
      edges: fc
        .uniqueArray(
          fc.tuple(
            fc.integer({ min: 0, max: channelCount - 1 }),
            fc.integer({ min: 0, max: Math.max(customerCount - 1, 0) }),
          ),
          { selector: ([s, t]) => `${s}:${t}`, maxLength: customerCount === 0 ? 0 : channelCount * customerCount },
        )
        .chain((pairs) =>
          fc.tuple(
            ...pairs.map(([s, t]) => fc.integer({ min: 1, max: 8 }).map((eighths) => [s, t, eighths / 8] as const)),
          ),
        ),
    }),
  )

describe('allocationValue', () => {
  it('sums each customer’s activation probability under the allocation', () => {
    const instance = budgetAllocationInstance(
      {
        channelCount: 2,
        customerCount: 2,
        bounds: [3, 3],
        edges: [
          [0, 0, 0.5],
          [0, 1, 0.25],
          [1, 1, 0.5],
        ],
      },
      csr,
    )
    expect(allocationValue(instance, [2, 1])).toBeCloseTo(1 - 0.25 + 1 - 0.5625 * 0.5, 12)
    expect(allocationValue(instance, [0, 0])).toBe(0)
  })

  it('keeps a probability too small to change 1 − p', () => {
    const instance = budgetAllocationInstance(
      { channelCount: 1, customerCount: 1, bounds: [1], edges: [[0, 0, 2 ** -55]] },
      csr,
    )
    expect(allocationValue(instance, [1])).toBe(2 ** -55)
  })

  it.each(graphs)('matches the edge-list reference in the %s layout', (_name, createGraph) => {
    fc.assert(
      fc.property(tinySpec, fc.array(fc.integer({ min: 0, max: 3 }), { minLength: 4, maxLength: 4 }), (spec, units) => {
        expect(allocationValue(budgetAllocationInstance(spec, createGraph), units)).toBeCloseTo(
          referenceValue(spec, units),
          12,
        )
      }),
      { seed: 20261119, numRuns: 200 },
    )
  })
})

describe('greedyAllocation', () => {
  it('spends a second unit on one channel when diminishing returns still favour it', () => {
    const instance = budgetAllocationInstance(
      {
        channelCount: 2,
        customerCount: 3,
        bounds: [2, 2],
        edges: [
          [0, 0, 0.875],
          [0, 1, 0.875],
          [1, 2, 0.125],
        ],
      },
      csr,
    )
    expect(Array.from(greedyAllocation(instance, 2).picks)).toEqual([0, 0])
  })

  it.each(graphs)('reaches the greedy guarantee against the enumerated optimum (%s)', (_name, createGraph) => {
    fc.assert(
      fc.property(tinySpec, fc.integer({ min: 0, max: 6 }), (spec, budget) => {
        const result = greedyAllocation(budgetAllocationInstance(spec, createGraph), budget)
        const capacity = spec.bounds.reduce((sum, bound) => sum + bound, 0)
        expect(result.picks.length).toBe(Math.min(budget, capacity))
        expect(Array.from(result.units).every((count, channel) => count <= spec.bounds[channel])).toBe(true)
        expect(result.value).toBeGreaterThanOrEqual(greedyGuarantee(budget) * referenceOptimum(spec, budget) - 1e-9)
      }),
      { seed: 20261119, numRuns: 300 },
    )
  })
})

describe.each(heaps)('lazyGreedyAllocation (%s)', (_name, createHeap) => {
  const lazy = lazyGreedyAllocation(createHeap)

  it.each(graphs)('spends every unit greedy spends, in the same order (%s)', (_graph, createGraph) => {
    fc.assert(
      fc.property(tinySpec, fc.integer({ min: 0, max: 8 }), (spec, budget) => {
        const instance = budgetAllocationInstance(spec, createGraph)
        const eager = greedyAllocation(instance, budget)
        const result = lazy(instance, budget)
        expect(Array.from(result.picks)).toEqual(Array.from(eager.picks))
        expect(result.value).toBe(eager.value)
        expect(result.evaluations).toBeLessThanOrEqual(eager.evaluations + spec.channelCount)
      }),
      { seed: 20261119, numRuns: 300 },
    )
  })
})

describe('stochasticGreedyAllocation', () => {
  it('derives the batch size from the channel count, budget, and threshold', () => {
    expect(stochasticGreedySampleSize(150, 75, 1 / 600)).toBe(12)
    expect(stochasticGreedySampleSize(4, 1000, 0.5)).toBe(1)
  })

  it('stays within the bounds and spends the whole budget it can', () => {
    fc.assert(
      fc.property(
        tinySpec,
        fc.integer({ min: 0, max: 8 }),
        fc.integer({ min: 0, max: 0xffff_ffff }),
        (spec, budget, seed) => {
          const result = stochasticGreedyAllocation(splitmix32(seed))(budgetAllocationInstance(spec, csr), budget)
          const capacity = spec.bounds.reduce((sum, bound) => sum + bound, 0)
          expect(result.picks.length).toBe(Math.min(budget, capacity))
          expect(Array.from(result.units).every((count, channel) => count <= spec.bounds[channel])).toBe(true)
          expect(result.value).toBeCloseTo(referenceValue(spec, result.units), 12)
        },
      ),
      { seed: 20261119, numRuns: 300 },
    )
  })

  it.each(graphs)(
    'spends what the upstream value-comparing SGL-I spends, at the same cost (%s)',
    (_name, createGraph) => {
      fc.assert(
        fc.property(
          tinySpec,
          fc.integer({ min: 1, max: 8 }),
          fc.integer({ min: 1, max: 3 }),
          fc.integer({ min: 0, max: 0xffff_ffff }),
          (spec, budget, batch, seed) => {
            const epsilon = Math.exp((-(batch + 0.5) * budget) / spec.channelCount)
            fc.pre(
              epsilon > 0 && epsilon < 1 && stochasticGreedySampleSize(spec.channelCount, budget, epsilon) === batch,
            )
            const result = stochasticGreedyAllocation(splitmix32(seed), epsilon)(
              budgetAllocationInstance(spec, createGraph),
              budget,
            )
            const expected = referenceStochasticGreedy(spec, budget, batch, splitmix32(seed))
            expect([Array.from(result.picks), result.evaluations]).toEqual([expected.picks, expected.evaluations])
          },
        ),
        { seed: 20261119, numRuns: 300 },
      )
    },
  )

  it('replays the same allocation from the same seed', () => {
    const spec: BudgetAllocationSpec = {
      channelCount: 6,
      customerCount: 5,
      bounds: [2, 2, 2, 2, 2, 2],
      edges: Array.from({ length: 6 }, (_, s) => [s, s % 5, 0.25 + s / 10] as const),
    }
    const instance = budgetAllocationInstance(spec, csr)
    const first = stochasticGreedyAllocation(splitmix32(7))(instance, 5)
    const second = stochasticGreedyAllocation(splitmix32(7))(instance, 5)
    expect(Array.from(second.picks)).toEqual(Array.from(first.picks))
  })
})

const code = (expected: string) =>
  expect.objectContaining({ packageName: '@knotkit/problem-budget-allocation', code: expected })

describe('input validation', () => {
  const instance = budgetAllocationInstance({ channelCount: 1, customerCount: 1, bounds: [1], edges: [[0, 0, 1]] }, csr)

  it.each([-1, 1.5, Number.NaN])('rejects budget %s in every solver', (budget) => {
    for (const solve of [
      greedyAllocation,
      lazyGreedyAllocation(GAIN_HEAP_PRESETS.binary),
      stochasticGreedyAllocation(splitmix32(1)),
    ]) {
      expect(() => solve(instance, budget)).toThrowError(code('INVALID_BUDGET'))
    }
  })

  it.each([0, 1, -0.5, Number.NaN])('rejects epsilon %s', (epsilon) => {
    expect(() => stochasticGreedyAllocation(splitmix32(1), epsilon)).toThrowError(code('INVALID_OPTIONS'))
  })

  it.each<[string, BudgetAllocationSpec]>([
    ['no channels', { channelCount: 0, customerCount: 1, bounds: [], edges: [] }],
    ['a missing bound', { channelCount: 2, customerCount: 1, bounds: [1], edges: [] }],
    ['a negative bound', { channelCount: 1, customerCount: 1, bounds: [-1], edges: [] }],
    ['a bound past 32-bit units', { channelCount: 1, customerCount: 1, bounds: [2 ** 31], edges: [] }],
    ['more vertices than a graph holds', { channelCount: 1, customerCount: 2 ** 31, bounds: [1], edges: [] }],
    ['an unknown channel', { channelCount: 1, customerCount: 1, bounds: [1], edges: [[1, 0, 0.5]] }],
    ['an unknown customer', { channelCount: 1, customerCount: 1, bounds: [1], edges: [[0, 1, 0.5]] }],
    ['a zero probability', { channelCount: 1, customerCount: 1, bounds: [1], edges: [[0, 0, 0]] }],
    ['a probability above one', { channelCount: 1, customerCount: 1, bounds: [1], edges: [[0, 0, 1.5]] }],
  ])('rejects an instance with %s', (_name, spec) => {
    expect(() => budgetAllocationInstance(spec, csr)).toThrowError(code('INVALID_INSTANCE'))
  })
})

describe('GAIN_HEAP_PRESETS and INSTANCE_GRAPH_PRESETS', () => {
  it('freeze the tables and key the graph layouts by kind', () => {
    expect(Object.isFrozen(GAIN_HEAP_PRESETS)).toBe(true)
    expect(Object.isFrozen(INSTANCE_GRAPH_PRESETS)).toBe(true)
    expect(Object.keys(GAIN_HEAP_PRESETS)).toEqual(['binary', 'k=2', 'k=4', 'k=8'])
    expect(
      layoutRows(['compressed-sparse-row', 'adjacency-list'] as const, INSTANCE_GRAPH_PRESETS).map(([kind, create]) => [
        kind,
        create({ vertexCount: 1, directed: true, weighted: true }).kind,
      ]),
    ).toEqual([
      ['compressed-sparse-row', 'compressed-sparse-row'],
      ['adjacency-list', 'adjacency-list'],
    ])
  })
})

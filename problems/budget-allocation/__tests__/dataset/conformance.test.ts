import { describe, expect, it } from 'bun:test'
import { splitmix32 } from 'knotkit/prng'
import { sha256Hex } from 'knotkit/testing'
import {
  GAIN_HEAP_PRESETS,
  IterationLimit,
  INSTANCE_GRAPH_PRESETS,
  branchAndBoundAllocation,
  greedyAllocation,
  lazyGreedyAllocation,
  relaxationBound,
  stochasticGreedyAllocation,
} from 'src'
import { budgets, exactBudgets, loadExactFixtures, loadFixtures } from '../support/instances'
import { referenceValue } from '../support/oracle'

const fixtures = loadFixtures()

it('replays the pinned instance inventory', async () => {
  expect(
    await Promise.all(
      fixtures.map(async (fixture) => {
        const spec = fixture.spec()
        const edges = [...spec.edges]

        return [
          fixture.name,
          edges.length,
          spec.bounds.reduce((sum, bound) => sum + bound, 0),
          await sha256Hex(JSON.stringify({ ...spec, edges })),
        ]
      }),
    ),
  ).toEqual([
    ['low-overlap', 7763, 9290, '8bc1b3342775c1ab5b594648bbc60aa35a69905edd4ac2f93156298b2918cfa9'],
    ['high-overlap', 14918, 4527, '63734dce9d5fcc90a31972bb7b5b9cfaa41ca21f531d4ba29316269b1fed3785'],
  ])
})

const pinned: Record<string, readonly (readonly [number, number, number])[]> = {
  'low-overlap': [
    [312.2297444246843, 22_500, 576],
    [564.7500446506097, 45_000, 956],
    [979.6160749812828, 90_000, 1768],
  ],
  'high-overlap': [
    [797.5631246688491, 11_250, 1176],
    [1125.9275077915952, 22_500, 2484],
    [1370.3870028397196, 45_000, 5125],
  ],
}

describe.each(fixtures)('$name', (fixture) => {
  const description = fixture.spec()
  const spec = { ...description, edges: [...description.edges] }

  it.each(Object.keys(INSTANCE_GRAPH_PRESETS) as (keyof typeof INSTANCE_GRAPH_PRESETS)[])(
    'lazy greedy over every heap spends exactly greedy’s units, at the pinned cost (%s)',
    (layout) => {
      const instance = fixture.load(layout)

      budgets.forEach((budget, i) => {
        const eager = greedyAllocation(instance, budget)
        const [value, evaluations, lazyEvaluations] = pinned[fixture.name][i]

        expect(eager.evaluations).toBe(evaluations)
        expect(eager.value).toBeCloseTo(value, 9)
        expect(eager.value).toBeCloseTo(referenceValue(spec, eager.units), 9)

        for (const createHeap of Object.values(GAIN_HEAP_PRESETS)) {
          const lazy = lazyGreedyAllocation(createHeap)(instance, budget)

          expect(Array.from(lazy.picks)).toEqual(Array.from(eager.picks))
          expect(lazy.evaluations).toBe(lazyEvaluations)
        }
      })
    },
  )

  it('keeps stochastic greedy within 1% of greedy on every one of 10 seeds', () => {
    const instance = fixture.load()

    for (const budget of budgets) {
      const greedy = greedyAllocation(instance, budget).value
      const ratios = Array.from(
        { length: 10 },
        (_, seed) => stochasticGreedyAllocation(splitmix32(seed))(instance, budget).value / greedy,
      )

      expect(Math.min(...ratios)).toBeGreaterThan(0.99)
    }
  })
})

const relaxationBounds: Record<string, readonly number[]> = {
  'low-overlap': [314.1623468159264, 567.352038801788, 982.4664024887495],
  'high-overlap': [799.7008906123064, 1127.054495320641, 1370.8520520615627],
}

describe.each(fixtures)('$name relaxation bound', (fixture) => {
  it('certifies greedy within 0.7% of the optimum at every budget', () => {
    const instance = fixture.load()

    budgets.forEach((budget, i) => {
      const { upperBound, iterations } = relaxationBound(instance, budget, { iterations: IterationLimit.make(2000) })

      expect([iterations, upperBound]).toEqual([2000, expect.closeTo(relaxationBounds[fixture.name][i], 6)])
      expect(greedyAllocation(instance, budget).value / upperBound).toBeGreaterThan(0.993)
    })
  })
})

describe('saturating family', () => {
  const exactFixtures = loadExactFixtures()

  it('replays the pinned instance inventory', async () => {
    const specs = exactFixtures.map((fixture) => {
      const spec = fixture.spec()

      return { ...spec, edges: [...spec.edges] }
    })

    expect(await sha256Hex(JSON.stringify(specs))).toBe(
      '44833a9cb1c1515a4832ef57c22e0c43f9b275af35457e8e93402c9dd0363b30',
    )
    expect(specs.map((spec) => spec.edges.length)).toEqual([129, 133, 168, 162, 181, 124, 138, 158, 151, 110])
  })

  it.each(exactBudgets)('proves greedy optimal on every instance at budget %i', (budget) => {
    const solve = branchAndBoundAllocation()

    for (const fixture of exactFixtures) {
      const instance = fixture.load()
      const result = solve(instance, budget)

      expect(result.optimal).toBe(true)
      expect(result.value).toBeCloseTo(greedyAllocation(instance, budget).value, 9)
      expect(result.upperBound).toBeLessThanOrEqual(result.value * (1 + 1e-9) + 1e-9)
    }
  })
})

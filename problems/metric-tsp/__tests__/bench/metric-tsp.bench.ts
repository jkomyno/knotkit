import { GRAPH_KINDS } from 'knotkit/graph'
import { splitmix32 } from 'knotkit/prng'
import { benchmarkSink, layoutRows } from 'knotkit/testing'
import { describe, test } from 'vitest'
import { closestInsertion, farthestInsertion, heldKarp, METRIC_TSP_GRAPH_PRESETS, mstWalk } from 'src'
import { type Fixture, loadFixtures } from '../support/fixtures'

const fixtures = loadFixtures()
const layouts = layoutRows(GRAPH_KINDS, METRIC_TSP_GRAPH_PRESETS)

const SEED = 100
const sink = benchmarkSink()

const walkTree = mstWalk
const exactTour = heldKarp
const insertClosest = closestInsertion
const insertFarthest = farthestInsertion
const seededSource = splitmix32

const LAYOUT_OPTIONS = {
  iterations: 0,
  time: 500,
  warmupIterations: 0,
  warmupTime: 300,
} as const

const ALGORITHM_OPTIONS = {
  iterations: 0,
  time: 500,
  warmupIterations: 0,
  warmupTime: 200,
} as const

const HELD_KARP_OPTIONS = {
  iterations: 0,
  time: 1_000,
  warmupIterations: 0,
  warmupTime: 300,
} as const

function fixtureNamed(name: string): Fixture {
  const fixture = fixtures.find((candidate) => candidate.name === name)

  if (fixture === undefined) {
    throw new Error(`No vendored fixture is named ${name}`)
  }

  return fixture
}

for (const name of ['kroA100', 'pcb442']) {
  const fixture = fixtureNamed(name)
  const instances = layouts.map(([layout]) => ({ layout, instance: fixture.load(layout) }))

  describe(`mstWalk (n = ${fixture.vertexCount}, instance = ${name})`, () => {
    test('every layout in GRAPH_KINDS', async ({ bench }) => {
      const rows = instances.map(({ layout, instance }) =>
        bench(`mst walk / ${layout}`, () => {
          sink[0] = walkTree(instance).length
        }),
      )

      await bench.compare(...rows, LAYOUT_OPTIONS)
    })
  })
}

const kroA100 = fixtureNamed('kroA100').load('compressed-sparse-row')

describe('mstWalk, closestInsertion, farthestInsertion (n = 100, instance = kroA100)', () => {
  test('tree walk and both insertion heuristics', async ({ bench }) => {
    await bench.compare(
      bench('mst walk', () => {
        sink[0] = walkTree(kroA100).length
      }),
      bench('closest insertion', () => {
        sink[0] = insertClosest(kroA100, { random: seededSource(SEED) }).length
      }),
      bench('farthest insertion', () => {
        sink[0] = insertFarthest(kroA100, { random: seededSource(SEED) }).length
      }),
      ALGORITHM_OPTIONS,
    )
  })
})

const burma14 = fixtureNamed('burma14').load('compressed-sparse-row')
const ulysses16 = fixtureNamed('ulysses16').load('compressed-sparse-row')

describe('heldKarp (instance = burma14, n = 14; instance = ulysses16, n = 16)', () => {
  test('exact solve at two vertex counts', async ({ bench }) => {
    await bench.compare(
      bench('held-karp (n = 14)', () => {
        sink[0] = exactTour(burma14).length
      }),
      bench('held-karp (n = 16)', () => {
        sink[0] = exactTour(ulysses16).length
      }),
      HELD_KARP_OPTIONS,
    )
  })
})

test('demo solvers on ulysses16', async ({ bench }) => {
  await bench.compare(
    bench('held-karp', () => {
      sink[0] = exactTour(ulysses16).length
    }),
    bench('mst walk', () => {
      sink[0] = walkTree(ulysses16).length
    }),
    bench('closest insertion', () => {
      sink[0] = insertClosest(ulysses16, { random: seededSource(42) }).length
    }),
    bench('farthest insertion', () => {
      sink[0] = insertFarthest(ulysses16, { random: seededSource(42) }).length
    }),
    HELD_KARP_OPTIONS,
  )
})

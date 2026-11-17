import { splitmix32 } from '@knotkit/prng'
import { benchmarkSink } from '@knotkit/testing'
import { describe, test } from 'vitest'
import { closestInsertion, farthestInsertion, heldKarp, mstWalk } from 'src'
import { type Fixture, loadFixtures } from '../support/fixtures'

const fixtures = loadFixtures()

function fixtureNamed(name: string): Fixture {
  const fixture = fixtures.find((candidate) => candidate.name === name)

  if (fixture === undefined) {
    throw new Error(`No vendored fixture is named ${name}`)
  }

  return fixture
}

const SEED = 100
const sink = benchmarkSink()

/** Fixed counts keep the exponential row bounded and every layout row equally sampled. */
const LAYOUT_OPTIONS = {
  iterations: 50,
  time: 0,
  warmupIterations: 200,
  warmupTime: 0,
} as const

const ALGORITHM_OPTIONS = {
  iterations: 50,
  time: 0,
  warmupIterations: 50,
  warmupTime: 0,
} as const

const HELD_KARP_OPTIONS = {
  iterations: 10,
  time: 0,
  warmupIterations: 3,
  warmupTime: 0,
} as const

for (const name of ['kroA100', 'pcb442']) {
  const fixture = fixtureNamed(name)
  const instances = ['compressed-sparse-row', 'adjacency-list', 'adjacency-matrix'] as const

  describe(`MST walk by graph layout (n = ${fixture.vertexCount}, instance = ${name})`, () => {
    test('all layouts', async ({ bench }) => {
      const rows = instances.map((layout) =>
        bench(`mst walk / ${layout}`, () => {
          sink[0] = mstWalk(fixture.load(layout)).length
        }),
      )

      await bench.compare(...rows, LAYOUT_OPTIONS)
    })
  })
}

const kroA100 = fixtureNamed('kroA100')

describe('Tour construction by algorithm (n = 100, instance = kroA100)', () => {
  test('MST walk and both insertion heuristics', async ({ bench }) => {
    const instance = kroA100.load('compressed-sparse-row')

    await bench.compare(
      bench('mst walk', () => {
        sink[0] = mstWalk(instance).length
      }),
      bench('closest insertion', () => {
        sink[0] = closestInsertion(instance, { random: splitmix32(SEED) }).length
      }),
      bench('farthest insertion', () => {
        sink[0] = farthestInsertion(instance, { random: splitmix32(SEED) }).length
      }),
      ALGORITHM_OPTIONS,
    )
  })
})

const burma14 = fixtureNamed('burma14')
const ulysses16 = fixtureNamed('ulysses16')

describe('Exact solve cost by vertex count (instance = burma14 at n = 14, ulysses16 at n = 16)', () => {
  test('Held-Karp on both instances', async ({ bench }) => {
    const small = burma14.load('compressed-sparse-row')
    const large = ulysses16.load('compressed-sparse-row')

    await bench.compare(
      bench('held-karp (n = 14)', () => {
        sink[0] = heldKarp(small).length
      }),
      bench('held-karp (n = 16)', () => {
        sink[0] = heldKarp(large).length
      }),
      HELD_KARP_OPTIONS,
    )
  })
})

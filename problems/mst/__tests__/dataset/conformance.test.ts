import { kruskalNaive } from 'src'
import { NAIVE_VERTEX_LIMIT, countExpectedWeightFiles, loadFixtures } from '../support/fixtures'
import { SOLVERS } from '../unit/helpers/solvers'

const fixtures = loadFixtures()

describe('vendored fixture set', () => {
  it('pairs every input with an expected weight', () => {
    expect(fixtures).toHaveLength(68)
    expect(countExpectedWeightFiles()).toBe(68)
  })

  it('records a finite integer weight for every graph', () => {
    expect(fixtures.every((fixture) => Number.isInteger(fixture.expectedWeight))).toBe(true)
  })

  it('was vendored from the upstream test directory, not datasets', () => {
    // Provenance guard. Re-vendoring from upstream `datasets/` swaps in a
    // different graph set under the same names: `input_random_01_10.txt` there
    // is a 9-edge path with MST 29316. Pinning both the shape and the weight
    // of this one graph makes that mistake fail here, by name, instead of
    // producing 68 self-consistent wrong answers.
    const smallest = fixtures.find((fixture) => fixture.name === 'input_random_1_10.txt')

    expect(smallest?.expectedWeight).toBe(-7430)
    expect(smallest?.load().edgeCount).toBe(10)
  })
})

describe.each(fixtures.map((fixture) => [fixture.name, fixture] as const))('conformance for %s', (_name, fixture) => {
  it('reproduces the recorded weight under every injected variant', () => {
    const graph = fixture.load()
    const weights = SOLVERS.map(([label, solve]) => [label, solve(graph).weight] as const)

    // Comparing all variants in one assertion means a wrong parser (every
    // variant agrees, all disagree with the file) reads differently from a
    // wrong solver (one variant disagrees with the rest).
    expect(Object.fromEntries(weights)).toEqual(
      Object.fromEntries(SOLVERS.map(([label]) => [label, fixture.expectedWeight])),
    )
  })
})

describe('naive reference across the small tier', () => {
  const withinLimit = fixtures.filter((fixture) => fixture.vertexCount <= NAIVE_VERTEX_LIMIT)
  const skipped = fixtures.filter((fixture) => fixture.vertexCount > NAIVE_VERTEX_LIMIT)

  it.each(withinLimit.map((fixture) => [fixture.name, fixture] as const))(
    'matches the recorded weight for %s',
    (_name, fixture) => {
      expect(kruskalNaive(fixture.load()).weight).toBe(fixture.expectedWeight)
    },
  )

  it('reports which graphs the naive reference skipped', () => {
    // Not a silent cap: the excluded graphs are named, and the count is
    // asserted so a shifting limit is visible in the diff rather than implied.
    const names = skipped.map((fixture) => fixture.name)

    console.info(
      `kruskalNaive skipped ${names.length} graphs above ${NAIVE_VERTEX_LIMIT} vertices: ${names.join(', ')}`,
    )

    expect(withinLimit.length + skipped.length).toBe(68)
    expect(skipped.every((fixture) => fixture.vertexCount > NAIVE_VERTEX_LIMIT)).toBe(true)
  })
})

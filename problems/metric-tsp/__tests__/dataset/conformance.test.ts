import { GRAPH_KINDS } from '@knotkit/graph'
import { splitmix32, uniformInt } from '@knotkit/prng'
import { layoutRows } from '@knotkit/testing'
import {
  closestInsertion,
  farthestInsertion,
  heldKarp,
  HELD_KARP_MAX_VERTEX_COUNT,
  METRIC_TSP_GRAPH_PRESETS,
  mstWalk,
  tourLength,
} from 'src'
import { loadFixtures } from '../support/fixtures'
import { referenceInsertion } from '../support/oracles'

const fixtures = loadFixtures()
const layouts = layoutRows(GRAPH_KINDS, METRIC_TSP_GRAPH_PRESETS)
/** The exact solver runs only where its `2^(n - 1) × (n - 1)` table stays small. */
const exactFixtures = fixtures.filter((fixture) => fixture.vertexCount <= HELD_KARP_MAX_VERTEX_COUNT)
/** The `O(n³)` reference insertion runs only where it stays well under a second. */
const referenceFixtures = fixtures.filter((fixture) => fixture.vertexCount <= 150)

describe('complete distance graph', () => {
  it.each(fixtures)('holds every pair once on every layout for $name', (fixture) => {
    for (const [layout] of layouts) {
      const instance = fixture.load(layout)
      const graph = instance.graph

      expect(graph.kind).toBe(layout)
      expect(graph.directed).toBe(false)
      expect(graph.weighted).toBe(true)
      expect(graph.vertexCount).toBe(fixture.vertexCount)
      expect(graph.edgeCount).toBe((fixture.vertexCount * (fixture.vertexCount - 1)) / 2)

      const { sources, targets, weights } = graph.edges()

      expect(sources).toHaveLength(graph.edgeCount)
      expect(targets).toHaveLength(graph.edgeCount)

      let mismatches = 0

      for (let edge = 0; edge < sources.length; edge += 1) {
        const from = sources[edge]
        const to = targets[edge]

        if (from >= to || weights?.[edge] !== instance.distance(from, to)) {
          mismatches += 1
        }
      }

      expect(mismatches).toBe(0)
    }
  })
})

describe('layout agreement', () => {
  it.each(fixtures)('answers the same MST walk on every layout for $name', (fixture) => {
    const [reference, ...others] = layouts.map(([layout]) => mstWalk(fixture.load(layout)))

    for (const result of others) {
      expect(Array.from(result.tour)).toEqual(Array.from(reference.tour))
      expect(result.length).toBe(reference.length)
      expect(result.mstWeight).toBe(reference.mstWeight)
    }
  })
})

describe('known optima', () => {
  it.each(fixtures)('keeps the MST walk of $name inside twice its optimum', (fixture) => {
    const result = mstWalk(fixture.load('compressed-sparse-row'))

    expect(result.length).toBe(tourLength(fixture.load('compressed-sparse-row'), result.tour))
    expect(result.mstWeight).toBeLessThanOrEqual(fixture.optimalLength)
    expect(result.length).toBeGreaterThanOrEqual(fixture.optimalLength)
    expect(result.length).toBeLessThanOrEqual(2 * fixture.optimalLength)
  })

  it.each(exactFixtures)('matches the known optimum of $name exactly', (fixture) => {
    const instance = fixture.load('compressed-sparse-row')
    const result = heldKarp(instance)

    expect(result.length).toBe(fixture.optimalLength)
    expect(result.length).toBe(tourLength(instance, result.tour))
  })

  it.each(fixtures)('never beats the known optimum of $name with an insertion heuristic', (fixture) => {
    const instance = fixture.load('compressed-sparse-row')
    const seed = fixture.index + 1

    const closest = closestInsertion(instance, { random: splitmix32(seed) })
    const farthest = farthestInsertion(instance, { random: splitmix32(seed) })

    expect(closest.length).toBe(tourLength(instance, closest.tour))
    expect(farthest.length).toBe(tourLength(instance, farthest.tour))
    expect(closest.length).toBeGreaterThanOrEqual(fixture.optimalLength)
    expect(farthest.length).toBeGreaterThanOrEqual(fixture.optimalLength)
  })

  it.each(referenceFixtures)('builds the reference insertion tours for $name', (fixture) => {
    const instance = fixture.load('compressed-sparse-row')
    const seed = fixture.index + 1
    const start = uniformInt(splitmix32(seed), instance.vertexCount)

    expect(closestInsertion(instance, { random: splitmix32(seed) }).tour).toEqual(
      referenceInsertion(instance, start, 'closest'),
    )
    expect(farthestInsertion(instance, { random: splitmix32(seed) }).tour).toEqual(
      referenceInsertion(instance, start, 'farthest'),
    )
  })
})

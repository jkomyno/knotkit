import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { GraphKind } from '@knotkit/graph'
import {
  type DistanceKind,
  type MetricTspInstance,
  type MetricTspInstanceInput,
  METRIC_TSP_GRAPH_PRESETS,
  metricTspInstance,
  parseTsplib,
} from 'src'

const fixturesDirectory = fileURLToPath(new URL('../../fixtures/', import.meta.url))

/**
 * The optimal tour length TSPLIB publishes for each vendored instance.
 *
 * The values are the TSPLIB95 library's known optima, computed with the same
 * `EUC_2D` rounding and `GEO` great-circle rule the parser decodes. The
 * upstream assignment benchmarked heuristics but never recorded an optimum, so
 * these come from the instance library rather than from the source repository.
 *
 * Held-Karp reproduces `burma14` and `ulysses16` exactly, and every heuristic
 * tour on every instance is at least its entry here. A tour below one of these
 * lengths means either the distance rule or the entry is wrong.
 */
export const OPTIMAL_TOUR_LENGTHS: Readonly<Record<string, number>> = Object.freeze({
  berlin52: 7542,
  burma14: 3323,
  ch150: 6528,
  d493: 35002,
  dsj1000: 18_659_688,
  eil51: 426,
  gr202: 40160,
  gr229: 134602,
  kroA100: 21282,
  kroD100: 21294,
  pcb442: 50778,
  ulysses16: 6859,
  ulysses22: 7013,
})

function readFixture(fileName: string): string {
  return readFileSync(`${fixturesDirectory}${fileName}`, 'utf8')
}

export interface Fixture {
  readonly name: string
  readonly fileName: string
  readonly index: number
  readonly vertexCount: number
  readonly distanceKind: DistanceKind
  readonly optimalLength: number
  readonly load: (layout: GraphKind) => MetricTspInstance
}

const FIXTURE_PATTERN = /^.+\.tsp$/

export function loadFixtures(): readonly Fixture[] {
  const fileNames = readdirSync(fixturesDirectory)
    .filter((fileName) => FIXTURE_PATTERN.test(fileName))
    .toSorted()

  return fileNames.map((fileName, index): Fixture => {
    const name = fileName.slice(0, -'.tsp'.length)
    const optimalLength = OPTIMAL_TOUR_LENGTHS[name]

    if (optimalLength === undefined) {
      throw new Error(`Fixture ${fileName} has no known optimal tour length in OPTIMAL_TOUR_LENGTHS`)
    }

    const input: MetricTspInstanceInput = parseTsplib(readFixture(fileName))
    const instances = new Map<GraphKind, MetricTspInstance>()

    return {
      name,
      fileName,
      index,
      vertexCount: input.points.length,
      distanceKind: input.distanceKind,
      optimalLength,
      load: (layout: GraphKind): MetricTspInstance => {
        const cached = instances.get(layout)

        if (cached !== undefined) {
          return cached
        }

        const instance = metricTspInstance({ ...input, graph: METRIC_TSP_GRAPH_PRESETS[layout] })

        instances.set(layout, instance)

        return instance
      },
    }
  })
}

export function countFixtureFiles(): number {
  return readdirSync(fixturesDirectory).filter((fileName) => FIXTURE_PATTERN.test(fileName)).length
}

export function fixtureSha256(fileName: string): string {
  return createHash('sha256').update(readFixture(fileName)).digest('hex')
}

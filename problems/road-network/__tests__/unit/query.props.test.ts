import fc from 'fast-check'
import { dijkstra } from '@knotkit/graph'
import { baselineDijkstra, baselineGraph, buildRoadGraph, layoutsFor, type RoadNetwork } from 'src'
import { distanceViolations } from '../support/optimality'
import { countParallelEdges } from '../support/parallel-edges'
import { bellmanFord } from './helpers/bellman-ford'
import { networkCaseArbitrary, type NetworkCase, networkOf } from './helpers/networks'

/**
 * Every layout that can hold the case's network.
 *
 * `layoutsFor` rather than a `layoutRows` sweep: the selection rule is part of
 * what these properties check, so a generated network with a repeated edge must
 * reach the matrix only if the matrix can hold it.
 */
function layouts(network: RoadNetwork) {
  return layoutsFor({ vertexCount: network.vertexCount, hasParallelEdges: countParallelEdges(network) > 0 })
}

/** Every layout that can hold the case's network, as `[kind, graph]` pairs. */
function graphsOf(network: RoadNetwork) {
  return layouts(network).map((layout) => [layout.kind, buildRoadGraph(network, layout)] as const)
}

function networkOfCase(testCase: NetworkCase): RoadNetwork {
  return networkOf(testCase.spec)
}

describe('shortest-path agreement on generated networks', () => {
  it('reaches every vertex at the distance the baseline and Bellman-Ford agree on', () => {
    fc.assert(
      fc.property(networkCaseArbitrary(), (testCase) => {
        const network = networkOfCase(testCase)
        const expected = Array.from(bellmanFord(network, testCase.sources))
        const baseline = Array.from(baselineDijkstra(baselineGraph(network), { sources: testCase.sources }).distance)

        expect(baseline).toEqual(expected)

        for (const [kind, graph] of graphsOf(network)) {
          expect(Array.from(dijkstra(graph, { sources: testCase.sources }).distance), `layout ${kind}`).toEqual(
            expected,
          )
        }
      }),
      { numRuns: 200 },
    )
  })

  it('answers byte for byte the same on every layout, parents included', () => {
    fc.assert(
      fc.property(networkCaseArbitrary(), (testCase) => {
        const results = graphsOf(networkOfCase(testCase)).map(
          ([kind, graph]) => [kind, dijkstra(graph, { sources: testCase.sources })] as const,
        )
        const [firstKind, first] = results[0]

        for (const [kind, result] of results.slice(1)) {
          expect(result.distance, `${firstKind} against ${kind}`).toEqual(first.distance)
          expect(result.parent, `${firstKind} against ${kind}`).toEqual(first.parent)
        }
      }),
      { numRuns: 200 },
    )
  })

  it('reports every vertex closer than the target at the distance the whole search gives it', () => {
    fc.assert(
      fc.property(networkCaseArbitrary(), (testCase) => {
        const network = networkOfCase(testCase)
        const [firstKind, firstGraph] = graphsOf(network)[0]
        const whole = dijkstra(firstGraph, { sources: testCase.sources }).distance
        const final = whole[testCase.target]
        const violations: string[] = []

        for (const layout of layouts(network)) {
          const bounded = dijkstra(buildRoadGraph(network, layout), {
            sources: testCase.sources,
            target: testCase.target,
          })

          if (bounded.distance[testCase.target] !== final) {
            violations.push(`layout ${layout.kind} misses the target's own distance ${String(final)}`)
          }

          for (let vertex = 0; vertex < network.vertexCount; vertex += 1) {
            const reported = bounded.distance[vertex]

            // A settled vertex is one the search reached before the target's
            // distance was final. Every vertex strictly closer than the target
            // must be one, and must carry the distance the whole search gives
            // it. That is the direction a search returning nothing would fail.
            if (whole[vertex] < final) {
              if (reported !== whole[vertex]) {
                violations.push(
                  `layout ${layout.kind} reports ${String(reported)} at vertex ${vertex}, which is ${whole[vertex]} away`,
                )
              }

              continue
            }

            if (reported <= final && reported !== whole[vertex]) {
              violations.push(
                `layout ${layout.kind} reports ${reported} at vertex ${vertex} instead of ${whole[vertex]}`,
              )
            }

            if (reported < Infinity && reported > final) {
              violations.push(
                `layout ${layout.kind} settled vertex ${vertex} at ${reported} past the target's ${final}`,
              )
            }
          }
        }

        expect(violations, `${firstKind} first`).toEqual([])
      }),
      { numRuns: 200 },
    )
  })

  it('answers with distances and parents that are their own proof of optimality', () => {
    fc.assert(
      fc.property(networkCaseArbitrary(), (testCase) => {
        const network = networkOfCase(testCase)

        for (const [kind, graph] of graphsOf(network)) {
          const { distance, parent } = dijkstra(graph, { sources: testCase.sources })

          expect(distanceViolations(network, testCase.sources, distance, parent), `layout ${kind}`).toEqual([])
        }
      }),
      { numRuns: 200 },
    )
  })
})

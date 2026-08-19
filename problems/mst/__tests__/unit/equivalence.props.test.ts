import { fc, test } from '@fast-check/vitest'
import { type Graph, type MstResult, NO_PARENT, kruskalNaive } from 'src'
import {
  type GeneratedGraph,
  connectedGraphArb,
  disconnectedGraphArb,
  toGraph,
  withWeights,
} from './helpers/connected-graph'
import { hasConsistentWeight, isSpanningTree, treeEdges } from './helpers/graphs'
import { SOLVERS } from './helpers/solvers'

/** Run every injected variant over `graph`. */
function solveAll(graph: Graph): MstResult[] {
  return SOLVERS.map(([, solve]) => solve(graph))
}

/** Canonical `"u-v"` keys of a result's edges, for set comparison. */
function edgeKeys(result: MstResult): Set<string> {
  return new Set(treeEdges(result).map(([u, v]) => `${u}-${v}`))
}

/** Walk from `vertex` to the root of the seeding tree, collecting the vertices passed. */
function pathToRoot(treeParents: readonly number[], vertex: number): number[] {
  const path = [vertex]
  let current = vertex

  while (treeParents[current] !== NO_PARENT) {
    current = treeParents[current]
    path.push(current)
  }

  return path
}

describe('every variant agrees with the naive reference', () => {
  test.prop([connectedGraphArb])('returns the reference weight', (generated) => {
    const graph = toGraph(generated)
    const expected = kruskalNaive(graph).weight

    return solveAll(graph).every((result) => result.weight === expected)
  })

  test.prop([connectedGraphArb])('returns a spanning tree of the input', (generated) => {
    const graph = toGraph(generated)

    return solveAll(graph).every((result) => isSpanningTree(graph, result))
  })

  test.prop([connectedGraphArb])('never fabricates an edge the graph does not have', (generated) => {
    const graph = toGraph(generated)

    return solveAll(graph).every((result) => hasConsistentWeight(graph, result))
  })
})

describe('minimum spanning tree characterizations', () => {
  test.prop([connectedGraphArb, fc.nat()])('respects the cut property', (generated, subsetSeed) => {
    const graph = toGraph(generated)
    // A deterministic, seed-derived subset — every other vertex offset by the seed.
    const inSubset = Array.from({ length: graph.vertexCount }, (_u, vertex) => (vertex + subsetSeed) % 3 === 0)

    let lightest = Number.POSITIVE_INFINITY
    let lightestCount = 0
    let lightestKey = ''

    for (let edge = 0; edge < graph.edgeCount; edge += 1) {
      const u = graph.edgeU[edge]
      const v = graph.edgeV[edge]

      if (inSubset[u] === inSubset[v]) {
        continue
      }

      const weight = graph.edgeW[edge]
      const key = u < v ? `${u}-${v}` : `${v}-${u}`

      if (weight < lightest) {
        lightest = weight
        lightestCount = 1
        lightestKey = key
      } else if (weight === lightest && key !== lightestKey) {
        lightestCount += 1
      }
    }

    if (lightestCount === 0) {
      return true
    }

    const results = solveAll(graph).map(edgeKeys)

    // A strictly unique lightest crossing edge is in every minimum spanning
    // tree; when the minimum ties, it is only guaranteed to be in some.
    return lightestCount === 1
      ? results.every((keys) => keys.has(lightestKey))
      : results.some((keys) => [...keys].some((key) => key === lightestKey))
  })

  test.prop([connectedGraphArb, fc.nat()])('respects the cycle property', (generated, cycleSeed) => {
    const { treeParents, edges, vertexCount } = generated

    if (vertexCount < 3) {
      return true
    }

    // The seeding tree plus any one extra edge closes exactly one cycle, whose
    // vertices are the two endpoints' root paths up to their meeting point.
    const extras = edges.slice(vertexCount - 1).filter(([u, v]) => u !== v)

    if (extras.length === 0) {
      return true
    }

    const [chordU, chordV, chordWeight] = extras[cycleSeed % extras.length]
    const fromU = pathToRoot(treeParents, chordU)
    const fromV = pathToRoot(treeParents, chordV)
    const onUPath = new Set(fromU)
    const meet = fromV.find((vertex) => onUPath.has(vertex))

    if (meet === undefined) {
      return true
    }

    /** Tree edges along one endpoint's path up to the meeting vertex, as `[child, weight]`. */
    const climb = (path: readonly number[]): [number, number][] => {
      const collected: [number, number][] = []

      for (const vertex of path) {
        if (vertex === meet) {
          break
        }

        collected.push([vertex, edges[vertex - 1][2]])
      }

      return collected
    }

    const cycleEdges: [string, number][] = [...climb(fromU), ...climb(fromV)].map(([child, weight]) => {
      const parent = treeParents[child]
      return [child < parent ? `${child}-${parent}` : `${parent}-${child}`, weight] as [string, number]
    })

    cycleEdges.push([chordU < chordV ? `${chordU}-${chordV}` : `${chordV}-${chordU}`, chordWeight])

    const heaviest = Math.max(...cycleEdges.map(([, weight]) => weight))
    const heaviestEdges = cycleEdges.filter(([, weight]) => weight === heaviest)

    // Only a *strictly* heaviest edge of a cycle is excluded from every
    // minimum spanning tree; a tied maximum may legitimately appear.
    if (heaviestEdges.length !== 1) {
      return true
    }

    const [excludedKey] = heaviestEdges[0]
    // A parallel copy of the same vertex pair elsewhere in the graph, at a
    // lighter weight, would put that key in a minimum spanning tree
    // legitimately — the excluded *edge* is still absent, but the key cannot
    // tell the two copies apart. Only check when the pair occurs once.
    const occurrences = edges.filter(([u, v]) => (u < v ? `${u}-${v}` : `${v}-${u}`) === excludedKey).length

    if (occurrences !== 1) {
      return true
    }

    return solveAll(toGraph(generated)).every((result) => !edgeKeys(result).has(excludedKey))
  })

  test.prop([connectedGraphArb, fc.integer({ min: -500, max: 500 })])(
    'shifts the total by c * (n - 1) when every weight shifts by c',
    (generated, shift) => {
      const graph = toGraph(generated)
      const shifted = toGraph({
        ...generated,
        edges: generated.edges.map(([u, v, w]) => [u, v, w + shift] as const),
      })
      const expected = kruskalNaive(graph).weight + shift * (graph.vertexCount - 1)

      return solveAll(shifted).every((result) => result.weight === expected)
    },
  )

  test.prop([
    connectedGraphArb.chain((generated) =>
      fc
        .uniqueArray(fc.integer({ min: -100_000, max: 100_000 }), {
          minLength: generated.edges.length,
          maxLength: generated.edges.length,
        })
        .map((weights) => withWeights(generated, weights)),
    ),
    fc.integer({ min: -500, max: 500 }),
  ])('keeps the edge set fixed under a shift when all weights are distinct', (generated, shift) => {
    const before = solveAll(toGraph(generated)).map(edgeKeys)
    const after = solveAll(
      toGraph({ ...generated, edges: generated.edges.map(([u, v, w]) => [u, v, w + shift] as const) }),
    ).map(edgeKeys)

    return before.every((keys, index) => keys.size === after[index].size && [...keys].every((k) => after[index].has(k)))
  })
})

describe('disconnected graphs', () => {
  test.prop([disconnectedGraphArb])('makes every variant fail the same way', (generated: GeneratedGraph) => {
    const graph = toGraph(generated)

    const codes = [...SOLVERS, ['kruskal/naive', kruskalNaive] as const].map(([, solve]) => {
      try {
        solve(graph)
        return 'no-throw'
      } catch (error) {
        return (error as { code?: string }).code ?? 'unknown'
      }
    })

    return codes.every((code) => code === 'DISCONNECTED_GRAPH')
  })
})

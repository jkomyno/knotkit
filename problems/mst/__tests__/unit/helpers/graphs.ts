import { type Graph, type MstResult, NO_PARENT, parseGraph } from 'src'

const textDecoder = new TextDecoder()

function readFixture(path: string): string {
  const result = Bun.spawnSync({ cmd: ['cat', path], stdout: 'pipe', stderr: 'pipe' })
  if (result.exitCode !== 0) throw new Error(textDecoder.decode(result.stderr))
  return textDecoder.decode(result.stdout)
}

/** One undirected edge as 1-based endpoints and a signed weight, matching the upstream text format. */
export type EdgeTriple = readonly [number, number, number]

/** Build a {@link Graph} from 1-based edge triples, going through the real parser. */
export function graphOf(vertexCount: number, edges: readonly EdgeTriple[]): Graph {
  return parseGraph(`${vertexCount} ${edges.length}\n${edges.map(([u, v, w]) => `${u} ${v} ${w}`).join('\n')}\n`)
}

/** Load one vendored fixture as a {@link Graph}. */
export function fixtureGraph(name: string): Graph {
  return parseGraph(readFixture(Bun.fileURLToPath(new URL(`../../../fixtures/${name}`, import.meta.url))))
}

/**
 * A 4-vertex square with one diagonal and a unique minimum spanning tree of
 * weight 6: edges (1,2), (1,4), and (2,3) at weights 1, 2, and 3.
 */
export const SQUARE_EDGES: readonly EdgeTriple[] = [
  [1, 2, 1],
  [2, 3, 3],
  [3, 4, 4],
  [1, 4, 2],
  [1, 3, 9],
]

/** The tree edges of {@link SQUARE_EDGES}, as sorted 0-based `[min, max]` pairs. */
export const SQUARE_MST_EDGES: readonly (readonly [number, number])[] = [
  [0, 1],
  [0, 3],
  [1, 2],
]

/**
 * Recover the tree's edge multiset from a parent array, as sorted 0-based
 * `[min, max]` pairs ordered canonically. Orientation is an artifact of which
 * vertex a solver happened to root at, so comparisons normalize it away.
 */
export function treeEdges(result: MstResult): [number, number][] {
  const edges: [number, number][] = []

  for (let vertex = 0; vertex < result.parents.length; vertex += 1) {
    const parent = result.parents[vertex]

    if (parent !== NO_PARENT) {
      edges.push(parent < vertex ? [parent, vertex] : [vertex, parent])
    }
  }

  return edges.toSorted((left, right) => left[0] - right[0] || left[1] - right[1])
}

/**
 * Check that a result's parent array really describes a spanning tree of
 * `graph`: exactly one root, `n - 1` edges, every vertex reachable from the
 * root by following parents, and no cycles.
 */
export function isSpanningTree(graph: Graph, result: MstResult): boolean {
  const { parents } = result
  const { vertexCount } = graph

  if (parents.length !== vertexCount) {
    return false
  }

  const roots = [...parents].filter((parent) => parent === NO_PARENT)

  if (roots.length !== 1 || treeEdges(result).length !== vertexCount - 1) {
    return false
  }

  // Walking upward from every vertex must terminate at the root within
  // `vertexCount` steps. A cycle or a stray second root shows up as an overrun.
  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    let steps = 0
    let current = vertex

    while (parents[current] !== NO_PARENT) {
      current = parents[current]
      steps += 1

      if (steps > vertexCount) {
        return false
      }
    }
  }

  return true
}

/**
 * Check that every edge of the result exists in `graph` with the weight the
 * result implicitly claims, and that the claimed total is the sum of those
 * weights. Guards against a solver fabricating an edge or mis-accumulating.
 */
export function hasConsistentWeight(graph: Graph, result: MstResult): boolean {
  let total = 0

  for (const [u, v] of treeEdges(result)) {
    let lightest = Number.POSITIVE_INFINITY

    for (let slot = graph.offsets[u]; slot < graph.offsets[u + 1]; slot += 1) {
      if (graph.targets[slot] === v && graph.weights[slot] < lightest) {
        lightest = graph.weights[slot]
      }
    }

    if (lightest === Number.POSITIVE_INFINITY) {
      return false
    }

    total += lightest
  }

  return total === result.weight
}

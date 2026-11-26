import { type Adjacency, breadthFirstSearch, connectedComponents, path } from 'knotkit/graph'
import { requireNumberedGraph, requireWord } from './internal/validation'
import type { WordGraph } from './word-graph'

/**
 * The three questions this problem measures, each answered over any
 * representation of the same word graph.
 *
 * A ladder is a sequence of words where consecutive words differ in exactly one
 * letter, so its length is one more than the number of hops a breadth-first
 * search reports. The two word queries read the dictionary the graph was built
 * over from the graph itself, because the adjacency only knows vertex ids and a
 * second dictionary could number other words.
 */

/** The two words a shortest ladder runs between. */
export interface LadderQuery {
  /** The word the ladder starts at. */
  readonly from: string
  /** The word the ladder ends at. */
  readonly to: string
}

/**
 * A word's reach, as a count of words per distance.
 *
 * `counts` is indexed by hops, so `counts[0]` is `1` (the word itself) and
 * `counts.length` is `maxDistance + 1`. `maxDistance` is `0` for a word whose
 * neighbors are all beyond the dictionary's other components, and every word
 * the search never reached is counted in `unreachable` instead.
 */
export interface LadderDistribution {
  /** How many words sit at each distance from the source, indexed by distance. */
  readonly counts: Int32Array
  /** How many words have no ladder from the source, the source itself excluded. */
  readonly unreachable: number
  /** The largest distance with a nonzero count: the source's eccentricity. */
  readonly maxDistance: number
}

/**
 * One shortest ladder from `query.from` to `query.to`, both ends included, or
 * `undefined` when no ladder joins them.
 *
 * A breadth-first search from `from` stopped at `to`, so the ladder is a
 * fewest-hops one. Among equally short ladders the search picks by ascending
 * vertex id, which is why every representation returns the same ladder rather
 * than merely one of the same length. Asking for a word to itself returns a
 * one-word ladder.
 *
 * Costs at most one walk of every row, plus `O(n)` for the search arrays:
 * `compressed-sparse-row` and `adjacency-list` read each row in `O(degree)`,
 * so a walk of every row is `O(n + m)`; `adjacency-matrix` scans
 * `ceil(n / 32)` words per row whatever its degree, so `O(n · ceil(n / 32) +
 * m)` even with no edge; `implicit` merges `wordLength` buckets per row,
 * `wordLength` comparisons per neighbor plus one closing pass that an isolated
 * word pays too, so `O((n + m) · wordLength)`.
 *
 * @throws {WordLadderInvalidInputError} With code `UNKNOWN_WORD` when either
 * word is not in `graph.dictionary`, and `VERTEX_COUNT_MISMATCH` when a
 * hand-built `graph` pairs an adjacency and a dictionary of different sizes.
 *
 * @example
 * ```ts
 * shortestLadder(graph, { from: 'chaos', to: 'order' }) // 13 words
 * ```
 */
export function shortestLadder(graph: WordGraph, query: LadderQuery): readonly string[] | undefined {
  requireNumberedGraph(graph, 'shortestLadder')

  const { dictionary, adjacency } = graph
  const from = requireWord(dictionary, query.from, 'shortestLadder')
  const to = requireWord(dictionary, query.to, 'shortestLadder')
  const search = breadthFirstSearch(adjacency, { sources: [from], target: to })
  const vertices = path(search, to)

  if (vertices === undefined) {
    return undefined
  }

  const ladder: string[] = []

  for (let index = 0; index < vertices.length; index += 1) {
    ladder.push(dictionary.words[vertices[index]])
  }

  return ladder
}

/**
 * How many words sit at each distance from `source`, from one full
 * breadth-first search.
 *
 * Reads every vertex the source reaches rather than stopping at a target, so
 * it walks every row of the source's component, plus `O(n)` for the search
 * arrays. At most, when that component is the whole graph:
 * `compressed-sparse-row` and `adjacency-list` read each row in `O(degree)`,
 * so a walk of every row is `O(n + m)`; `adjacency-matrix` scans
 * `ceil(n / 32)` words per row whatever its degree, so `O(n · ceil(n / 32) +
 * m)` even with no edge; `implicit` merges `wordLength` buckets per row,
 * `wordLength` comparisons per neighbor plus one closing pass that an isolated
 * word pays too, so `O((n + m) · wordLength)`.
 *
 * @throws {WordLadderInvalidInputError} With code `UNKNOWN_WORD` when `source`
 * is not in `graph.dictionary`, and `VERTEX_COUNT_MISMATCH` when a hand-built
 * `graph` pairs an adjacency and a dictionary of different sizes.
 *
 * @example
 * ```ts
 * ladderDistribution(graph, 'chaos').maxDistance // 18 on the SGB words
 * ```
 */
export function ladderDistribution(graph: WordGraph, source: string): LadderDistribution {
  requireNumberedGraph(graph, 'ladderDistribution')

  const { dictionary, adjacency } = graph
  const from = requireWord(dictionary, source, 'ladderDistribution')
  const { distance } = breadthFirstSearch(adjacency, { sources: [from] })

  let maxDistance = 0
  let unreachable = 0

  for (let vertex = 0; vertex < distance.length; vertex += 1) {
    const hops = distance[vertex]

    if (hops < 0) {
      unreachable += 1
    } else if (hops > maxDistance) {
      maxDistance = hops
    }
  }

  const counts = new Int32Array(maxDistance + 1)

  for (let vertex = 0; vertex < distance.length; vertex += 1) {
    const hops = distance[vertex]

    if (hops >= 0) {
      counts[hops] += 1
    }
  }

  return { counts, unreachable, maxDistance }
}

/**
 * The sizes of the graph's connected components, largest first.
 *
 * Every word in a component can reach every other word in it, so this answers
 * "how much of the dictionary is one family of words". A size of `1` is a word
 * with no neighbor at all, which Knuth's own program for this graph prints
 * separately.
 *
 * Costs one walk of every row, plus `O(c log c)` to sort the `c` sizes:
 * `compressed-sparse-row` and `adjacency-list` read each row in `O(degree)`,
 * so a walk of every row is `O(n + m)`; `adjacency-matrix` scans
 * `ceil(n / 32)` words per row whatever its degree, so `O(n · ceil(n / 32) +
 * m)` even with no edge; `implicit` merges `wordLength` buckets per row,
 * `wordLength` comparisons per neighbor plus one closing pass that an isolated
 * word pays too, so `O((n + m) · wordLength)`.
 *
 * @throws {GraphInvalidInputError} With code `UNDIRECTED_GRAPH_REQUIRED` when
 * `adjacency` is directed.
 *
 * @example
 * ```ts
 * componentSizes(graph.adjacency)[0] // 4493 on the SGB words
 * ```
 */
export function componentSizes(adjacency: Adjacency): Int32Array {
  const { component, count } = connectedComponents(adjacency)
  const sizes = new Int32Array(count)

  for (let vertex = 0; vertex < component.length; vertex += 1) {
    sizes[component[vertex]] += 1
  }

  return sizes.toSorted((left, right) => right - left)
}

/**
 * How many edges the graph has, by walking every row.
 *
 * This is the question the implicit representation cannot answer from storage,
 * so it costs a full walk of the graph. A stored `Graph` reports its own
 * `edgeCount` without a walk; reach for this when you hold a bare `Adjacency`.
 *
 * Costs one walk of every row:
 * `compressed-sparse-row` and `adjacency-list` read each row in `O(degree)`,
 * so a walk of every row is `O(n + m)`; `adjacency-matrix` scans
 * `ceil(n / 32)` words per row whatever its degree, so `O(n · ceil(n / 32) +
 * m)` even with no edge; `implicit` merges `wordLength` buckets per row,
 * `wordLength` comparisons per neighbor plus one closing pass that an isolated
 * word pays too, so `O((n + m) · wordLength)`.
 *
 * On an undirected graph each edge arrives from both ends and the total is
 * halved. A self-loop arrives once, so it is set aside before halving and added
 * back once. A directed graph's total is already its edge count.
 *
 * @example
 * ```ts
 * edgeCount(implicitWordGraph(dictionary).adjacency) // 14135 on the SGB words
 * ```
 */
export function edgeCount(adjacency: Adjacency): number {
  let row = 0
  let arrivals = 0
  let loops = 0
  const count = (neighbor: number): void => {
    arrivals += 1

    if (neighbor === row) {
      loops += 1
    }
  }

  for (let vertex = 0; vertex < adjacency.vertexCount; vertex += 1) {
    row = vertex
    adjacency.forEachNeighbor(vertex, count)
  }

  return adjacency.directed ? arrivals : (arrivals - loops) / 2 + loops
}

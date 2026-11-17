# `@knotkit/graph`

[![npm version](https://img.shields.io/npm/v/@knotkit/graph?style=flat-square&color=blue)](https://www.npmjs.com/package/@knotkit/graph)
[![bundle size](https://img.shields.io/bundlejs/size/@knotkit/graph?style=flat-square)](https://bundlejs.com/?q=@knotkit%2Fgraph)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3D@knotkit%2Fgraph&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=@knotkit%2Fgraph)

`@knotkit/graph` is a graph over the vertices `0 … vertexCount - 1`, with the questions callers ask first: how far is
everything from here, what is the cheapest route, in what order can these be built, and how many separate pieces are
there. Three storage layouts share one `Graph` contract: `compressedSparseRowGraph` packs every row into one flat array,
`adjacencyListGraph` keeps one growable row per vertex, and `adjacencyMatrixGraph` stores one bit or one weight per
vertex pair. Every layout walks a vertex's neighbors in ascending id, so swapping the layout changes what an answer
costs and never the answer. The algorithms also run over a board of cells, or any graph you describe with a callback,
without storing it.

## Install

```bash
npm install @knotkit/graph
```

`@knotkit/graph` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

An order for courses with prerequisites, or the cycle that makes one impossible:

```ts
import { compressedSparseRowGraph, topologicalOrder } from '@knotkit/graph'

// [course, prerequisite] pairs: each edge runs from the prerequisite to the course.
const prerequisites = [
  [1, 0],
  [2, 0],
  [3, 1],
  [3, 2],
] as const
const courses = compressedSparseRowGraph({
  vertexCount: 4,
  directed: true,
  weighted: false,
  edges: prerequisites.map(([course, before]) => [before, course] as const),
})

const result = topologicalOrder(courses)
if (result.acyclic)
  result.order // Int32Array [0, 1, 2, 3]
else result.cycle // the courses that wait on each other
```

The cheapest route, from 1-based input. Pass `n + 1` vertices and leave vertex `0` isolated:

```ts
import { compressedSparseRowGraph, dijkstra, path } from '@knotkit/graph'

const times = [
  [2, 1, 1],
  [2, 3, 1],
  [3, 4, 1],
] as const
const network = compressedSparseRowGraph({ vertexCount: 5, directed: true, weighted: true, edges: times })

const delays = dijkstra(network, { sources: [2] })
delays.distance // Float64Array [Infinity, 1, 0, 1, 2]
path(delays, 4) // Int32Array [2, 3, 4]
```

A board of cells is a graph without being stored as one. Spreading from every rotten orange at once is one multi-source
search, and counting islands is one call:

```ts
import { breadthFirstSearch, connectedComponents, gridAdjacency } from '@knotkit/graph'

const grid = [
  [2, 1, 1],
  [1, 1, 0],
  [0, 1, 1],
]
const board = gridAdjacency({ rows: 3, columns: 3, open: (cell) => grid[Math.floor(cell / 3)][cell % 3] !== 0 })

const { distance } = breadthFirstSearch(board, { sources: [board.cell(0, 0)] })
Math.max(...distance) // 4 minutes until the last orange rots

connectedComponents(board).count // 3: one patch of oranges, and each empty cell on its own
```

A graph that grows as you discover it:

```ts
import { adjacencyListGraph } from '@knotkit/graph'

const roads = adjacencyListGraph({ vertexCount: 2, directed: false, weighted: true })
const town = roads.addVertex() // 2
roads.addEdge(0, town, 7) // true
roads.addEdge(town, 0, 7) // false: the same road, already stored
roads.deleteEdge(0, town) // true
```

A graph you never store, such as words one letter apart, is any object with `vertexCount`, `directed`, and
`forEachNeighbor`. Every algorithm except `floydWarshall` accepts it:

```ts
import { breadthFirstSearch, type Adjacency } from '@knotkit/graph'

const words = ['hot', 'dot', 'dog', 'cog', 'lot', 'log']
const oneLetterApart = (a: string, b: string) => [...a].filter((letter, index) => letter !== b[index]).length === 1
const ladder: Adjacency = {
  vertexCount: words.length,
  directed: false,
  forEachNeighbor: (word, visit) => {
    for (let other = 0; other < words.length; other += 1) if (oneLetterApart(words[word], words[other])) visit(other, 1)
  },
}

breadthFirstSearch(ladder, { sources: [0] }).distance[3] // 3 steps from "hot" to "cog"
```

### Convert between layouts

`edges()` returns columns, and every factory accepts them back, so a conversion is one call and never builds a tuple:

```ts
import { GRAPH_LAYOUTS } from '@knotkit/graph'

const frozen = GRAPH_LAYOUTS['compressed-sparse-row']({ ...flags, edges: mutable.edges() })
```

`flags` is the four flags the source graph reports: `directed`, `weighted`, `parallelEdges`, and `selfLoops`. The matrix
cannot hold parallel edges, so it rejects a multigraph.

### String keys

Vertices are dense integers because every result is an array indexed by vertex. Intern string keys with a `Map`:

```ts
const ids = new Map<string, number>()
const id = (key: string) => ids.get(key) ?? (ids.set(key, ids.size), ids.size - 1)
```

## Choose an implementation

All three layouts store the same edges and answer the same calls. Pick on two facts you have: whether edges arrive after
construction, and how dense the graph is.

| Fact you have                                                                             | Layout                     |
| ----------------------------------------------------------------------------------------- | -------------------------- |
| the edge set is known when you build the graph                                            | `compressedSparseRowGraph` |
| edges or vertices arrive after construction                                               | `adjacencyListGraph`       |
| at least 5% of vertex pairs are edges and you probe `hasEdge`, or you run `floydWarshall` | `adjacencyMatrixGraph`     |

`compressed-sparse-row` is the recommended default and the first entry in `GRAPH_KINDS`. Its rows are contiguous, so a
search walks memory in order: in the benchmark below, at degree 10, it runs within 1.2 to 1.5 times of a hand-written
loop over the same arrays and 3 to 5 times faster than the adjacency list. `adjacency-list` is the only layout that
grows, and its separate rows are what make it slower and larger. `adjacency-matrix` answers `hasEdge` in one read, 2.1
to 3.0 times faster than the other two at 25% density, and at 5% density its bit matrix is already smaller than packed
rows. Every matrix walk pays for the absent pairs, so its searches ran 5 to 12 times slower than packed rows at every
density measured.

| Member                         | `adjacency-list`                                                                                       | `compressed-sparse-row`                  | `adjacency-matrix`               |
| ------------------------------ | ------------------------------------------------------------------------------------------------------ | ---------------------------------------- | -------------------------------- |
| memory                         | about 16 bytes per vertex, plus about 200 bytes of overhead and 4 bytes per arc for each non-empty row | `4(n + 1) + 4m'` bytes, `+ 8m'` weighted | `n²/8` bytes, `8n²` weighted     |
| build from `m` edges           | `O(n + m)`                                                                                             | `O(n + m)`                               | `O(n²/32 + m)`, `O(n²)` weighted |
| `hasEdge`                      | `O(log d)`                                                                                             | `O(log d)`                               | `O(1)`                           |
| `forEachNeighbor`, `neighbors` | `O(d)`                                                                                                 | `O(d)`                                   | `O(n/32 + d)`, `O(n)` weighted   |
| `outDegree`                    | `O(1)`                                                                                                 | `O(1)`                                   | `O(1)`                           |
| `inDegree`, directed           | `O(1)`, from reverse rows                                                                              | `O(1)` after a lazy `O(n + m)` build     | `O(1)`                           |
| `forEachPredecessor`, directed | `O(d)`                                                                                                 | `O(d)` after the same build              | `O(n)`                           |
| `edges()`                      | `O(n + m)`                                                                                             | `O(n + m)`                               | `O(n²/32 + m)`                   |
| `addEdge`, `deleteEdge`        | `O(log d + d)`                                                                                         | not on the type                          | not on the type                  |
| `addVertex`                    | `O(1)` amortized                                                                                       | not on the type                          | not on the type                  |

`d` is a vertex's degree, and `m'` is the stored arcs: `m` when directed, about `2m` when undirected. A directed
adjacency list keeps a reverse row per vertex, so its memory doubles. A directed compressed-sparse-row graph builds its
transposed rows on the first predecessor query and keeps them. A loop of `addEdge` calls on one hub of degree `d` costs
`O(d²)` in shifting; pass a large edge set as `edges` instead, which builds in linear time.

## API

Every factory takes the same options record:

```ts
interface GraphOptions {
  readonly vertexCount: number // vertices are 0 … vertexCount - 1
  readonly directed: boolean // required
  readonly weighted: boolean // required
  readonly parallelEdges?: boolean // keep repeated edges as copies; default false
  readonly selfLoops?: boolean // allow an edge from a vertex to itself; default false
  readonly edges?: Iterable<GraphEdgeTuple> | GraphEdges // [from, to] or [from, to, weight] tuples, or edges() columns
}
```

`directed` and `weighted` have no default, because guessing either wrong changes every answer. On a weighted graph every
edge needs a finite weight; on an unweighted graph a weight is an error, and every walk reports weight `1`. On a simple
graph a repeated edge with the same weight is a no-op and one with a different weight throws `PARALLEL_EDGE`; on an
undirected graph `[u, v]` and `[v, u]` are the same edge. Construction behaves as if each edge were added in order, and
a failing edge leaves no graph behind.

| Member                                                              | Returns                                                                                          |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `kind`                                                              | `'compressed-sparse-row'`, `'adjacency-list'`, or `'adjacency-matrix'`                           |
| `vertexCount`, `edgeCount`                                          | the two cardinalities; an undirected edge and a self-loop count once                             |
| `directed`, `weighted`                                              | the two required flags                                                                           |
| `parallelEdges`, `selfLoops`                                        | the two multigraph flags                                                                         |
| `hasEdge(from, to)`                                                 | whether an edge runs from `from` to `to`; `false` for an endpoint outside the graph              |
| `outDegree(v)`, `inDegree(v)`                                       | stored edges leaving and entering `v`, parallel copies included                                  |
| `forEachNeighbor(v, visit)`                                         | calls `visit(neighbor, weight)` per stored edge out of `v`, ascending, copies in insertion order |
| `forEachPredecessor(v, visit)`                                      | the same for edges into `v`                                                                      |
| `neighbors(v)`                                                      | a fresh `Int32Array` in `forEachNeighbor` order                                                  |
| `edges()`                                                           | fresh `{ sources, targets, weights }` columns; an undirected edge once, `source <= target`       |
| `addVertex()`, `addEdge(from, to, weight?)`, `deleteEdge(from, to)` | `adjacencyListGraph` only                                                                        |

| Algorithm                                                           | Answer                                                                                        |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `breadthFirstSearch(adjacency, { sources, target? })`               | `{ distance, parent, visitOrder }`, all `Int32Array`; `-1` marks unreached                    |
| `dijkstra(adjacency, { sources, target?, cost? })`                  | `{ distance: Float64Array, parent }`; `Infinity` marks unreached                              |
| `topologicalOrder(adjacency)`                                       | `{ acyclic: true, order }` or `{ acyclic: false, cycle }`                                     |
| `connectedComponents(adjacency)`                                    | `{ count, component }`, labels numbered by each component's smallest vertex                   |
| `floydWarshall(graph)`                                              | `{ negativeCycle: false, distance }` (row-major `n × n`) or `{ negativeCycle: true, vertex }` |
| `path(result, target)`                                              | the vertices from a source to `target`, or `undefined` when unreached                         |
| `gridAdjacency({ rows, columns, connectivity?, open?, passable? })` | an `Adjacency` over cells `row * columns + column`, with `cell(row, column)`                  |

`cost(from, to, weight)` replaces the stored weight for one `dijkstra` walk and must return a non-negative number.
`dijkstra` and `floydWarshall` keep their literature names because each carries a precondition you check: `dijkstra`
needs non-negative costs, and `floydWarshall` costs `O(n³)` time and `8n²` bytes. A cycle and a negative cycle are
answers, not errors. `topologicalOrder` needs a directed graph, and `connectedComponents` an undirected one. On a grid,
`open` closes cells and keeps the grid undirected, and `passable` refuses single moves and makes it directed.

Every algorithm is deterministic: sources are taken in the order given, and neighbors in ascending id, so equal inputs
give byte-equal results on every layout and on a hand-written `Adjacency`.

A visitor that mutates the adjacency list it is walking makes the walk throw `MODIFIED_DURING_ITERATION` when it
returns. The same holds for a `cost` callback that mutates the graph `dijkstra` walks.

## Save and restore

```ts
import { deserializeGraph, serializeGraph } from '@knotkit/graph'

const bytes = serializeGraph(graph) // Uint8Array
const restored = deserializeGraph(bytes) // same kind, flags, vertexCount, and edges()
```

The artifact is the graph's `edges()` columns inside a `@knotkit/wire` envelope: sources delta-coded, targets at the
smallest width that holds a vertex, and weights as little-endian `float64`, with the kind and the four flags in the
header. Two graphs with equal flags and edges serialize to equal bytes. Pass `{ integrity: true }` to add a CRC-32
section. Decoding checks every edge before any graph is built, and allocates no more than `GRAPH_MAX_DECODE_VERTICES`
(`2 ** 24`) vertices and the payload's own length; `serializeGraph` refuses a graph its own decoder would.

## Errors

Every throw is a `GraphInvalidInputError` or a `GraphParseError` with a `code` from `GRAPH_ERROR_CODES`.

| Code                                                   | Raised when                                                                                       |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `INVALID_VERTEX_COUNT`                                 | `vertexCount` is not an integer in `0 … GRAPH_MAX_VERTEX_COUNT`                                   |
| `INVALID_VERTEX`                                       | an endpoint, source, target, or vertex argument is outside the graph                              |
| `INVALID_EDGE`                                         | an edge is not a 2- or 3-tuple, or edge columns differ in length                                  |
| `INVALID_WEIGHT`                                       | a weight is not finite, or a `cost` is not a number                                               |
| `MISSING_WEIGHT`, `UNEXPECTED_WEIGHT`                  | an edge disagrees with the graph's `weighted` flag                                                |
| `INVALID_FLAG`                                         | `directed`, `weighted`, `parallelEdges`, or `selfLoops` is not a boolean                          |
| `SELF_LOOP`, `PARALLEL_EDGE`                           | a simple graph receives an edge it cannot hold                                                    |
| `PARALLEL_EDGES_UNSUPPORTED`                           | `adjacencyMatrixGraph` receives `parallelEdges: true`                                             |
| `NEGATIVE_WEIGHT`                                      | `dijkstra` walks a negative cost                                                                  |
| `DIRECTED_GRAPH_REQUIRED`, `UNDIRECTED_GRAPH_REQUIRED` | an algorithm receives the other direction                                                         |
| `INVALID_GRID`                                         | grid dimensions are not positive integers, pass the vertex limit, or connectivity is not 4 or 8   |
| `MAX_CAPACITY_EXCEEDED`                                | a matrix or distance matrix passes `GRAPH_MAX_MATRIX_BYTES`, or the runtime refuses an allocation |
| `MODIFIED_DURING_ITERATION`                            | a callback mutates the adjacency list being walked                                                |
| `FOREIGN_GRAPH`, `SERIALIZATION_LIMIT_EXCEEDED`        | `serializeGraph` receives an object this package did not build, or one past the decode budget     |
| `GRAPH_PARSE_ERROR_CODES`                              | `deserializeGraph` receives malformed, truncated, over-budget, or inconsistent bytes              |

## Performance

Measured on an Apple M1 Pro, macOS 14.4, inside the Vitest bench runner, under Bun 1.4.0 (JSC) and Node.js 26.8.1 (V8),
over the seeded inputs `__tests__/bench/graph.bench.ts` builds. Each value is the mean of the run's samples, with every
input built outside the timed body. The random graphs are directed, with each source emitting `m / n` edges to uniform
targets.

Breadth-first search from vertex 0, `n = 100,000`:

| Workload, mean time               | `m / n = 1.3` JSC | V8      | `m / n = 10` JSC | V8     | `m / n = 100` JSC | V8     |
| --------------------------------- | ----------------- | ------- | ---------------- | ------ | ----------------- | ------ |
| `compressed-sparse-row`           | 0.89 ms           | 0.82 ms | 2.6 ms           | 3.6 ms | 29 ms             | 32 ms  |
| `adjacency-list`                  | 1.2 ms            | 5.3 ms  | 8.7 ms           | 19 ms  | 46 ms             | 53 ms  |
| hand-written CSR loop             | 0.35 ms           | 0.50 ms | 1.8 ms           | 3.1 ms | 28 ms             | 32 ms  |
| the same loop, same outputs       | 0.54 ms           | 0.78 ms | 2.1 ms           | 3.8 ms | 28 ms             | 32 ms  |
| `number[][]` and an `Array` queue | 3.8 ms            | 9.2 ms  | 33 ms            | 61 ms  | 142 ms            | 299 ms |
| `Map<number, number[]>`           | 5.1 ms            | 11 ms   | 43 ms            | 78 ms  | 153 ms            | 286 ms |

"Same outputs" is the hand-written loop allocating and filling what `breadthFirstSearch` returns: distance, parent, and
visit order. The gap between it and `compressed-sparse-row` is the cost of the API.

| Workload, mean time, `n = 100,000`, `m / n = 10` | `compressed-sparse-row` JSC | V8     | `adjacency-list` JSC | V8     |
| ------------------------------------------------ | --------------------------- | ------ | -------------------- | ------ |
| build from columns, weighted                     | 65 ms                       | 115 ms | 137 ms               | 345 ms |
| build from tuples, weighted                      | 68 ms                       | 121 ms | 142 ms               | 362 ms |
| `dijkstra`, weights 1 … 7                        | 121 ms                      | 156 ms | 163 ms               | 198 ms |
| `edges()`                                        | 1.6 ms                      | 6.4 ms | 3.3 ms               | 5.9 ms |
| `serializeGraph`                                 | 45 ms                       | 72 ms  | 44 ms                | 70 ms  |
| convert to the other layout                      | 128 ms                      | 325 ms | 56 ms                | 110 ms |

Dense graphs, `n = 2,000`, 100,000 random `hasEdge` probes and one breadth-first search:

| Workload, mean time    | 5% JSC  | V8      | 25% JSC | V8     | 50% JSC | V8     |
| ---------------------- | ------- | ------- | ------- | ------ | ------- | ------ |
| `hasEdge`, matrix      | 3.1 ms  | 7.6 ms  | 3.5 ms  | 8.8 ms | 4.0 ms  | 9.3 ms |
| `hasEdge`, packed rows | 7.8 ms  | 17 ms   | 10 ms   | 23 ms  | 13 ms   | 27 ms  |
| `hasEdge`, list        | 8.0 ms  | 15 ms   | 11 ms   | 19 ms  | 14 ms   | 23 ms  |
| search, matrix         | 1.3 ms  | 2.7 ms  | 3.8 ms  | 8.9 ms | 7.4 ms  | 16 ms  |
| search, packed rows    | 0.17 ms | 0.24 ms | 0.72 ms | 1.1 ms | 1.4 ms  | 2.1 ms |

A breadth-first search over a 1,000 × 1,000 `gridAdjacency` with 30% of cells closed takes 72 ms on JSC and 132 ms on
V8, against 20 ms and 25 ms for a hand-written loop over the same board. The grid computes every move through `open`, so
a hot loop over a fixed board is faster stored as a `compressedSparseRowGraph`.

Memory, measured with `process.memoryUsage()` under Node.js 26.8.1, `n = 100,000`: `compressed-sparse-row` takes 4.45
bytes per arc at `m / n = 10`, matching `4(n + 1) + 4m'`. `adjacency-list` takes 546 bytes per vertex directed (with
reverse rows) and 299 undirected at the same density, because each non-empty row is its own typed array; isolated
vertices cost it 16 bytes each undirected and 32 directed, against 4 for packed rows. At `n = 2,000` and 5% density the
unweighted matrix is 504 KB against 808 KB of packed rows.

## How it works

Construction validates every edge in input order, then sorts the edges by source and target with two stable counting
passes, or a comparison sort when the vertex count dwarfs the edge count, and drops no-op repeats on a simple graph.
Every layout builds from those canonical columns, which is why all three agree on row order and on `edges()`. An
undirected edge is stored once per endpoint, and a self-loop once.

`compressed-sparse-row` stores `offsets` (`n + 1` entries) and one `targets` array, so row `u` is
`targets[offsets[u] … offsets[u + 1] - 1]`. `adjacency-list` keeps one typed array per non-empty row with spare
capacity, inserts by binary search, and shifts the row's tail. `adjacency-matrix` keeps `⌈n / 32⌉` 32-bit words per row
and scans set bits with `Math.clz32`, or a row-major `Float64Array` with `Infinity` for "no edge".

The algorithms read this package's graphs through a private per-row cursor over their storage, so a search does one call
per vertex rather than one per neighbor, and `breadthFirstSearch` reads packed rows with no call at all. Any other
`Adjacency` is read through `forEachNeighbor` with one visitor per search. `dijkstra` orders its frontier with
`@knotkit/heap`'s indexed `minPriorityQueue`, using `updateKey` for decrease-key. `topologicalOrder` runs Kahn's
algorithm, then a depth-first walk over the vertices it left behind to extract one cycle.

## References

- Yousef Saad,
  [_Iterative Methods for Sparse Linear Systems_](https://www-users.cse.umn.edu/~saad/IterMethBook_2ndEd.pdf), §3.4 —
  the compressed sparse row format.
- Arthur B. Kahn, "Topological sorting of large networks", _Communications of the ACM_ 5(11), 1962.
- Edsger W. Dijkstra, "A note on two problems in connexion with graphs", _Numerische Mathematik_ 1, 1959.
- Robert W. Floyd, "Algorithm 97: Shortest path", _Communications of the ACM_ 5(6), 1962.
- [petgraph](https://docs.rs/petgraph) and the [Boost Graph Library](https://www.boost.org/libs/graph) — algorithms
  written against a minimal capability rather than one layout, which is what `Adjacency` is here.

## License

MIT © Alberto Schiabel. See [LICENSE](./LICENSE).

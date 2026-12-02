# `knotkit/graph`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/graph&style=flat-square)](https://bundlejs.com/?q=knotkit%2Fgraph)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3Dknotkit&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=knotkit)
[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/graph/)

`knotkit/graph` is a graph over the vertices `0 … vertexCount - 1`, with the questions callers ask first: how far is
everything from here, what is the cheapest route, in what order can these be built, and how many separate pieces are
there. Three storage layouts share one `Graph` contract: `compressedSparseRowGraph` packs every row into one flat array,
`adjacencyListGraph` keeps one growable row per vertex in one shared array, and `adjacencyMatrixGraph` stores one bit or
one weight per vertex pair. Every layout walks a vertex's neighbors in ascending id, so swapping the layout changes what
an answer costs and never the answer. The algorithms also run over a board of cells, or any graph you describe with a
callback, without storing it.

## Install

```bash
npm install knotkit
```

`knotkit/graph` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

An order for courses with prerequisites, or the cycle that makes one impossible:

```ts
import { compressedSparseRowGraph, topologicalOrder } from 'knotkit/graph'

// [course, prerequisite] pairs: each edge runs prerequisite -> course.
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
if (result.acyclic) result.order // Int32Array [0, 1, 2, 3]
else result.cycle // the courses that wait on each other
```

Group modules with circular dependencies, then read the groups in build order. Each edge runs from prerequisite to
dependent.

```ts
import { compressedSparseRowGraph, stronglyConnectedComponents } from 'knotkit/graph'

const modules = ['types', 'schema', 'parser', 'api']
const dependencies = compressedSparseRowGraph({
  vertexCount: modules.length,
  directed: true,
  weighted: false,
  edges: [
    [0, 1],
    [1, 0],
    [1, 2],
    [2, 3],
  ],
})

const { count, component } = stronglyConnectedComponents(dependencies)
const buildGroups = Array.from({ length: count }, (): string[] => [])
for (const [vertex, name] of modules.entries()) {
  buildGroups[component[vertex]].push(name)
}
buildGroups // [['types', 'schema'], ['parser'], ['api']]
```

To build a graph of the groups, project each edge through `component` and discard edges that stay inside one group. Pass
the remaining pairs and `vertexCount: count` to `compressedSparseRowGraph`. The default unweighted simple graph
coalesces repeated pairs. The component labels already order the groups, so the new graph is useful when you also need
to traverse dependencies between groups.

The cheapest route, from 1-based input. Pass `n + 1` vertices and leave vertex `0` isolated:

```ts
import { compressedSparseRowGraph, dijkstra, path } from 'knotkit/graph'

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
search, and the connected patches come from one call:

```ts
import { breadthFirstSearch, connectedComponents, gridAdjacency } from 'knotkit/graph'

const grid = [
  [2, 1, 1],
  [1, 1, 0],
  [0, 1, 1],
]
const board = gridAdjacency({ rows: 3, columns: 3, open: (cell) => grid[Math.floor(cell / 3)][cell % 3] !== 0 })

const { distance } = breadthFirstSearch(board, { sources: [board.cell(0, 0)] })
Math.max(...distance) // 4 minutes until the last orange rots

// A closed cell is still a vertex, alone in its own component, so count patches among the open cells.
const { component } = connectedComponents(board)
const patches = new Set<number>()
for (let cell = 0; cell < board.vertexCount; cell += 1)
  if (grid[Math.floor(cell / 3)][cell % 3] !== 0) patches.add(component[cell])
patches.size // 1 patch of oranges; connectedComponents(board).count is 3, counting each empty cell
```

A graph that grows as you discover it:

```ts
import { adjacencyListGraph } from 'knotkit/graph'

const roads = adjacencyListGraph({ vertexCount: 2, directed: false, weighted: true })
const town = roads.addVertex() // 2
roads.addEdge(0, town, 7) // true
roads.addEdge(town, 0, 7) // false: the same road, already stored
roads.deleteEdge(0, town) // true
```

A graph you never store, such as words one letter apart, is any object with `vertexCount`, `directed`, and
`forEachNeighbor`. Every algorithm except `floydWarshall` accepts it:

```ts
import { breadthFirstSearch, type Adjacency } from 'knotkit/graph'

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

```ts continue
import { __GRAPH_LAYOUTS } from 'knotkit/graph'

const { directed, weighted, parallelEdges, selfLoops } = mutable
const frozen = __GRAPH_LAYOUTS['compressed-sparse-row']({
  vertexCount: mutable.vertexCount,
  directed,
  weighted,
  parallelEdges,
  selfLoops,
  edges: mutable.edges(),
})
```

The matrix cannot hold parallel edges, so it rejects a multigraph. Each row of `__GRAPH_LAYOUTS` keeps its factory's
return type, and `kind` narrows a `Graph`: after `if (graph.kind === 'adjacency-list')`, `graph` is a `MutableGraph`
with its mutators, which is how a graph from `deserializeGraph` regains them.

### String keys

Vertices are dense integers because every result is an array indexed by vertex. Intern string keys with a `Map`:

```ts
const ids = new Map<string, number>()
const id = (key: string) => ids.get(key) ?? (ids.set(key, ids.size), ids.size - 1)
```

### Demo

Compare the modeled buffer sizes, run an implicit grid traversal, and group circular build dependencies.

Run `bun run demo:graph --no-input` from the repository root. On the
[graph module page](https://knotkit.jkomyno.dev/modules/graph/#try-it), change **Parser back edge** to see the first two
groups merge while the API stays in its own group.

![At 2,048 vertices the adjacency matrix stays at 512 KiB, the adjacency list passes it at 29 arcs per vertex, and compressed sparse rows pass it at 63.](./figures/layout-storage.png)

The formulas model buffers for 2,048 vertices with directed, unweighted edges. The list includes reverse rows and packed
rows exclude the lazy transpose. List storage supports edits. A matrix uses direct edge lookups.
[Storage formulas](#performance)

![Breadth-first search from a grid corner reaches fewer cells at distances 2 to 4 when three cells are blocked, and still reaches all 22 open cells.](./figures/grid-frontier.png)

The second plot counts the cells first reached at each distance in a fixed 5 × 5 grid with three blocked cells, beside
the same grid with no blocked cells. Use an implicit grid when a small neighbor rule can replace stored edges.

![Four modules form three build groups. Types and schema share the first group, followed by parser and API.](./figures/build-groups.png)

## Choose an implementation

All three layouts store the same edges and answer the same calls. Pick on two facts you have: whether edges arrive after
construction, and how dense the graph is.

| Fact you have                                                                   | Layout                     |
| ------------------------------------------------------------------------------- | -------------------------- |
| the edge set is known when you build the graph                                  | `compressedSparseRowGraph` |
| edges or vertices arrive after construction                                     | `adjacencyListGraph`       |
| no pair repeats, at least 5% of vertex pairs are edges, and you probe `hasEdge` | `adjacencyMatrixGraph`     |

`floydWarshall` runs on every layout and allocates its own `8n²`-byte distance matrix, so an all-pairs question does not
pick the layout: build the graph by the rows above and pass it in.

`compressed-sparse-row` is the recommended default and the first entry in `GRAPH_KINDS`. It is the smallest layout, it
cannot change after construction, and its rows are contiguous, so a search walks memory in order: in the benchmark
below, at degree 10, it runs within 1.2 times of a hand-written loop over the same rows. `adjacency-list` is the only
layout that grows. It keeps every row as a slot in one shared array, so its searches ran within 1.3 times of packed rows
at every degree measured, and within 1.11 times from degree 10 up. It is larger: 4.6 bytes per stored arc undirected
against 4.2 for packed rows at degree 10, and a directed list stores every edge twice, once per direction, for 104 bytes
per vertex against 44. `adjacency-matrix` answers `hasEdge` in one read, 2.8 to 3.2 times faster than the other two at
25% density, and at 5% density its bit matrix is already smaller than packed rows. Every matrix walk pays for the absent
pairs, so its searches ran 4 to 11 times slower than packed rows at every density measured.

| Member                         | `adjacency-list`                                                                    | `compressed-sparse-row`                          | `adjacency-matrix`               |
| ------------------------------ | ----------------------------------------------------------------------------------- | ------------------------------------------------ | -------------------------------- |
| memory                         | `12n + 4m'` bytes built from edges, `+ 8m'` weighted; up to about twice after edits | `4(n + 1) + 4m'` bytes, `+ 8m'` weighted         | `n²/8` bytes, `8n²` weighted     |
| build from `m` edges           | `O(n + m)`                                                                          | `O(n + m)`                                       | `O(n²/32 + m)`, `O(n²)` weighted |
| `hasEdge`                      | `O(log d)`                                                                          | `O(log d)`                                       | `O(1)`                           |
| `forEachNeighbor`, `neighbors` | `O(d)`                                                                              | `O(d)`                                           | `O(n/32 + d)`, `O(n)` weighted   |
| `outDegree`                    | `O(1)`                                                                              | `O(1)`                                           | `O(1)`                           |
| `inDegree`, directed           | `O(1)`, from reverse rows                                                           | `O(1)` after a lazy `O(n + m)` count, `4n` bytes | `O(1)`                           |
| `forEachPredecessor`, directed | `O(d)`                                                                              | `O(d)` after a lazy `O(n + m)` transpose         | `O(n)`                           |
| `edges()`                      | `O(n + m)`                                                                          | `O(n + m)`                                       | `O(n²/32 + m)`                   |
| `addEdge`, `deleteEdge`        | `O(log d + d)` amortized                                                            | not on the type                                  | not on the type                  |
| `addVertex`                    | `O(1)` amortized                                                                    | not on the type                                  | not on the type                  |

`d` is a vertex's degree, and `m'` is the stored arcs: `m` when directed, about `2m` when undirected. A directed
adjacency list keeps a reverse row per vertex, so its memory doubles. Edits leave spare capacity and dead slots behind
until a compaction, which runs once they pass half the stored arcs plus half the vertex count. A directed
compressed-sparse-row graph counts its in-degrees on the first `inDegree` call, and builds its transposed rows, another
`4(n + 1) + 4m` bytes, only on the first `forEachPredecessor` call. A loop of `addEdge` calls on one hub of degree `d`
costs `O(d²)` in shifting; pass a large edge set as `edges` instead, which builds in linear time.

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

| Algorithm                                                            | Answer                                                                                        |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `breadthFirstSearch(adjacency, { sources, target? })`                | `{ distance, parent, visitOrder }`, all `Int32Array`; `-1` marks unreached                    |
| `dijkstra(adjacency, { sources, target?, targets?, cost?, trace? })` | `{ distance: Float64Array, parent }`; `Infinity` marks unreached                              |
| `topologicalOrder(adjacency)`                                        | `{ acyclic: true, order }` or `{ acyclic: false, cycle }`                                     |
| `connectedComponents(adjacency)`                                     | `{ count, component }`, labels numbered by each component's smallest vertex                   |
| `stronglyConnectedComponents(adjacency)`                             | `{ count, component }`, labels in topological order on a directed graph                       |
| `floydWarshall(graph)`                                               | `{ negativeCycle: false, distance }` (row-major `n × n`) or `{ negativeCycle: true, vertex }` |
| `path(result, target)`                                               | the vertices from a source to `target`, or `undefined` when unreached                         |
| `gridAdjacency({ rows, columns, connectivity?, open?, passable? })`  | an `Adjacency` over cells `row * columns + column`, with `cell(row, column)`                  |

`dijkstra(graph, { sources: [0], targets: [4, 8] })` runs one search from vertex `0` and stops once both requested
distances are final. It treats `target` and `targets` as a union, ignores duplicates, and exhausts the frontier if there
are no requested targets or if any are unreachable. The result keeps only settled distances and parents.

`cost(from, to, weight)` replaces the stored weight for one `dijkstra` walk and must return a non-negative number. The
search prices every edge out of each expanded vertex, including edges back into settled vertices. It throws
`NEGATIVE_WEIGHT` if it encounters a negative cost. It skips expansion of the final requested target. Distances are
float64 sums, subject to rounding. A sum that overflows to `Infinity` reads as unreached. `dijkstra` and `floydWarshall`
keep their literature names because each carries a precondition you check: `dijkstra` needs non-negative costs, and
`floydWarshall` costs `O(n³)` time and `8n²` bytes, plus a Bellman-Ford pass over the rows when it finds a negative
cycle, so the vertex it names lies on that cycle. A cycle and a negative cycle are answers, not errors.
`topologicalOrder` and `stronglyConnectedComponents` need a directed graph. `connectedComponents` needs an undirected
one. On a grid, `open` closes cells and keeps the grid undirected, and `passable` refuses single moves and makes it
directed.

Strong component labels are dense in `0 … count - 1`. Edges between different labels point forward. Independent groups
can have several valid orders. The result is the same across layouts for the same vertex IDs and ordered rows. Every
isolated vertex has its own label. Self-loops and parallel edges leave the grouping unchanged.

Pass `trace: []` to `dijkstra` to record each step for replay: `{ kind: 'settle', vertex, distance }` when a vertex
leaves the frontier, and `{ kind: 'relax', from, to, weight, distance, improved }` for each edge into an unsettled
vertex, where `distance` is the total offered and `improved` says it beat the best known. Settles come in non-decreasing
distance. The result is the same with or without `trace`, and omitting it allocates no step objects.

Every algorithm is deterministic: sources are taken in the order given, and neighbors in ascending id, so equal inputs
give byte-equal results on every layout and on a hand-written `Adjacency`.

A visitor that mutates the adjacency list it is walking makes the walk throw `MODIFIED_DURING_ITERATION` when it
returns. The same holds for a `cost` callback that mutates the graph `dijkstra` walks.

## Save and restore

```ts
import { deserializeGraph, serializeGraph } from 'knotkit/graph/wire'

const bytes = serializeGraph(graph) // Uint8Array
const restored = deserializeGraph(bytes) // same kind, flags, vertexCount, and edges()
```

Serialization lives in the `knotkit/graph/wire` subpath; the main entrypoint does not load it.

The artifact is the graph's `edges()` columns inside a `knotkit/wire` envelope: sources delta-coded, targets at the
smallest width that holds a vertex, and weights as little-endian `float64`, with the kind and the four flags in the
header. Two graphs serialize to equal bytes when they have the same kind, vertex count, flags, and `edges()`, and are
written by the same package version with the same `integrity` setting. Pass `{ integrity: true }` to add a CRC-32
section. Decoding checks every edge before any graph is built, and allocates no more than `GRAPH_MAX_DECODE_VERTICES`
(`2 ** 24`) vertices and the payload's own length; `serializeGraph` refuses a graph its own decoder would.

## Errors

Every throw is a `GraphInvalidInputError` or a `GraphParseError` with a `code` from `GRAPH_ERROR_CODES`.

| Code                                                   | Raised when                                                                                                         |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `INVALID_VERTEX_COUNT`                                 | `vertexCount` is not an integer in `0 … GRAPH_MAX_VERTEX_COUNT`                                                     |
| `INVALID_VERTEX`                                       | an endpoint, source, target, or vertex argument is outside the graph                                                |
| `INVALID_EDGE`                                         | an edge is not a 2- or 3-tuple, or edge columns differ in length                                                    |
| `INVALID_WEIGHT`                                       | a weight is not finite, a `cost` is not a number, or a hand-written `Adjacency` reports a weight that is not finite |
| `MISSING_WEIGHT`, `UNEXPECTED_WEIGHT`                  | an edge disagrees with the graph's `weighted` flag                                                                  |
| `INVALID_FLAG`                                         | `directed`, `weighted`, `parallelEdges`, or `selfLoops` is not a boolean                                            |
| `SELF_LOOP`, `PARALLEL_EDGE`                           | a simple graph receives an edge it cannot hold                                                                      |
| `PARALLEL_EDGES_UNSUPPORTED`                           | `adjacencyMatrixGraph` receives `parallelEdges: true`                                                               |
| `NEGATIVE_WEIGHT`                                      | `dijkstra` walks a negative cost                                                                                    |
| `DIRECTED_GRAPH_REQUIRED`, `UNDIRECTED_GRAPH_REQUIRED` | an algorithm receives the other direction                                                                           |
| `INVALID_GRID`                                         | grid dimensions are not positive integers, pass the vertex limit, or connectivity is not 4 or 8                     |
| `MAX_CAPACITY_EXCEEDED`                                | a matrix or distance matrix passes `GRAPH_MAX_MATRIX_BYTES`, or the runtime refuses an allocation                   |
| `MODIFIED_DURING_ITERATION`                            | a callback mutates the adjacency list being walked                                                                  |
| `FOREIGN_GRAPH`, `SERIALIZATION_LIMIT_EXCEEDED`        | `serializeGraph` receives an object this package did not build, or one past the decode budget                       |
| `GRAPH_PARSE_ERROR_CODES`                              | `deserializeGraph` receives malformed, truncated, over-budget, or inconsistent bytes                                |

## Performance

The strong-components benchmark compares iterative Tarjan with a two-pass Kosaraju reference built on the public
adjacency API. The build graphs have 1,024 and 16,384 vertices, with rings of 16 mutually dependent modules and edges to
the next group. The graph and the reference's reverse rows are prepared before timing. Both solvers return the same
component labels and count. Run `bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts` from
`packages/graph` and add `-t stronglyConnectedComponents` to select this comparison.

Measured on an Apple M1 Pro, macOS 14.4, inside the Vitest bench runner, under Bun 1.4.0 (JSC) and Node.js 26.8.1 (V8),
over the seeded inputs `__tests__/bench/graph.bench.ts` builds. Each value is the mean of the run's samples, with every
input built outside the timed body. The random graphs are directed, with each source emitting `m / n` edges to uniform
targets. Run to run noise is large at this scale, so the `n = 100,000` tables report the median of five runs for
breadth-first search and the average of two runs for the rest. Reproduce the Bun tables from `packages/graph` with
`bun test --conditions=@knotkit/source ./__tests__/bench/graph.bench.ts`, and append `-t "breadthFirstSearch"` or
another test name to run one table.

Breadth-first search from vertex 0, `n = 100,000`:

| Workload, mean time               | `m / n = 1.3` JSC | V8      | `m / n = 10` JSC | V8     | `m / n = 100` JSC | V8     |
| --------------------------------- | ----------------- | ------- | ---------------- | ------ | ----------------- | ------ |
| `compressed-sparse-row`           | 0.53 ms           | 0.81 ms | 2.7 ms           | 3.3 ms | 24 ms             | 26 ms  |
| `adjacency-list`                  | 0.56 ms           | 1.0 ms  | 2.7 ms           | 3.7 ms | 25 ms             | 27 ms  |
| hand-written CSR loop             | 0.37 ms           | 0.53 ms | 2.3 ms           | 2.8 ms | 24 ms             | 26 ms  |
| the same loop, same outputs       | 0.54 ms           | 0.75 ms | 2.6 ms           | 3.4 ms | 24 ms             | 27 ms  |
| `number[][]` and an `Array` queue | 3.5 ms            | 6.5 ms  | 30 ms            | 47 ms  | 117 ms            | 268 ms |
| `Map<number, number[]>`           | 4.2 ms            | 7.9 ms  | 40 ms            | 60 ms  | 126 ms            | 279 ms |

"Same outputs" is the hand-written loop allocating and filling what `breadthFirstSearch` returns: distance, parent, and
visit order. Every hand-written row walks the rows a graph's `edges()` returns, in the same order the package walks
them, and before timing the suite checks once that the same-outputs loop returns exactly what `breadthFirstSearch` does
on every layout. The gap between that row and `compressed-sparse-row` is the cost of the API.

| Workload, mean time, `n = 100,000`, `m / n = 10` | `compressed-sparse-row` JSC | V8     | `adjacency-list` JSC | V8     |
| ------------------------------------------------ | --------------------------- | ------ | -------------------- | ------ |
| build from columns, weighted                     | 45 ms                       | 51 ms  | 50 ms                | 63 ms  |
| build from tuples, weighted                      | 48 ms                       | 55 ms  | 55 ms                | 66 ms  |
| `dijkstra`, weights 1 … 7                        | 101 ms                      | 166 ms | 111 ms               | 168 ms |
| `edges()`                                        | 2.2 ms                      | 4.8 ms | 1.9 ms               | 4.8 ms |
| `serializeGraph`                                 | 35 ms                       | 65 ms  | 35 ms                | 66 ms  |
| `deserializeGraph`                               | 20 ms                       | 68 ms  | 25 ms                | 77 ms  |
| convert to the other layout                      | 39 ms                       | 56 ms  | 33 ms                | 46 ms  |

Dense graphs, `n = 2,000`, 100,000 random `hasEdge` probes and one breadth-first search:

| Workload, mean time    | 5% JSC  | V8      | 25% JSC | V8     | 50% JSC | V8     |
| ---------------------- | ------- | ------- | ------- | ------ | ------- | ------ |
| `hasEdge`, matrix      | 3.0 ms  | 8.1 ms  | 3.5 ms  | 9.2 ms | 4.2 ms  | 9.7 ms |
| `hasEdge`, packed rows | 7.9 ms  | 18 ms   | 11 ms   | 26 ms  | 17 ms   | 31 ms  |
| `hasEdge`, list        | 8.1 ms  | 18 ms   | 10 ms   | 26 ms  | 18 ms   | 31 ms  |
| search, matrix         | 1.4 ms  | 2.9 ms  | 3.8 ms  | 9.3 ms | 8.2 ms  | 17 ms  |
| search, packed rows    | 0.36 ms | 0.26 ms | 0.87 ms | 1.2 ms | 1.5 ms  | 2.3 ms |
| search, list           | 0.20 ms | 0.23 ms | 0.75 ms | 1.2 ms | 1.5 ms  | 2.2 ms |

A breadth-first search over a 1,000 × 1,000 `gridAdjacency` with 30% of cells closed takes 68 ms on JSC and 132 ms on
V8, against 20 ms and 29 ms for a hand-written loop over the same board. The grid computes every move through `open`, so
a hot loop over a fixed board is faster stored as a `compressedSparseRowGraph`.

Memory follows from the storage, so these figures are formulas rather than measurements. `m'` is the stored arcs: `m`
when directed, and `2m` less the self-loops when undirected; a weighted graph adds 8 bytes per arc.
`compressed-sparse-row` takes `4(n + 1) + 4m'` bytes: at `n = 100,000` and `m / n = 10` that is 4.4 bytes per stored arc
directed and 4.2 undirected, or 44 and 84 bytes per vertex. `adjacency-list` built from `edges` takes `12n + 4m'` bytes
per direction and keeps both directions when directed: 92 bytes per vertex undirected and 104 directed, which is 4.6 and
5.2 bytes per stored arc counting reverse rows. An isolated vertex costs it 12 bytes undirected and 24 directed, against
4 for packed rows. Edits leave dead slots and spare row capacity behind. Before the shared array grows they are at most
half the stored arcs plus half the vertex count plus 16 slots, or it compacts instead; a growth at most doubles the
slots in use plus the room the insertion asked for; and a deletion that leaves more waste than that bound compacts the
array to the stored arcs plus an eighth. A directed `compressed-sparse-row` graph's first `inDegree` call adds `4n`
bytes of counts, and its first `forEachPredecessor` call `4(n + 1) + 4m` bytes of transposed rows, after which the
counts are dropped. The unweighted matrix takes `4n⌈n / 32⌉` bytes: 504 KB at `n = 2,000`, against 808 KB of packed rows
at 5% density.

## How it works

Construction validates every edge in input order, then sorts the edges by source and target with two stable counting
passes, or a comparison sort when the vertex count dwarfs the edge count, and drops no-op repeats on a simple graph.
Every layout builds from those canonical columns, which is why all three agree on row order and on `edges()`. An
undirected edge is stored once per endpoint, and a self-loop once.

`compressed-sparse-row` stores `offsets` (`n + 1` entries) and one `targets` array, so row `u` is
`targets[offsets[u] … offsets[u + 1] - 1]`. `adjacency-list` keeps every row as a slot in one shared `targets` array,
with a start, an end, and a capacity per vertex, so row `u` is `targets[starts[u] … ends[u] - 1]`. Construction lays the
rows out back to back in vertex order, as packed rows do. `addEdge` inserts by binary search and shifts the row's tail;
a full row grows in place when its slot is last, and otherwise moves to the end of the array with doubled capacity,
leaving its old slot dead. Once dead slots and spare capacity pass half the stored arcs plus half the vertex count, the
next growth or deletion compacts every row back to back at its exact length, so a graph that shrinks gives its memory
back. `adjacency-matrix` keeps `⌈n / 32⌉` 32-bit words per row and scans set bits with `Math.clz32`, or a row-major
`Float64Array` with `Infinity` for "no edge".

The algorithms read this package's graphs through a private per-row cursor over their storage, so a search does one call
per vertex rather than one per neighbor. `breadthFirstSearch` reads the rows of `compressed-sparse-row` and
`adjacency-list` with no call at all, after one check that the graph did not change while it read the sources. Any other
`Adjacency` is read through `forEachNeighbor` with one visitor per search. `dijkstra` orders its frontier with
`knotkit/heap`'s indexed `minPriorityQueue`, using `updateKey` for decrease-key. `topologicalOrder` runs Kahn's
algorithm, then a depth-first walk over the vertices it left behind to extract one cycle.

`stronglyConnectedComponents` uses iterative Tarjan. A depth-first stack tracks suspended row walks. A second stack
holds vertices whose components are still open. When a vertex cannot reach an earlier open vertex through its remaining
descendants, the algorithm closes its component. It closes sinks first, then reverses the labels in one pass. It reads
each row once, uses `O(n)` workspace on packed rows and adjacency lists, and copies only active rows when the adjacency
reuses its row buffer. That takes up to `O(n + m)` workspace on a matrix or callback adjacency.

### Formal verification

`bun run check:structures graph` checks strong components on all 512 directed edge masks, including self-loops, on three
vertices across all three layouts. The [model](../../verification/models/StronglyConnectedComponents.tla) enumerates
paths independently. It checks that equal labels mean mutual reachability, labels are dense, and each edge between
components points toward a larger label. Removing label reversal fails on `0 → 1`. Ignoring low-link updates from active
neighbors fails on `0 ↔ 1`.

The same command checks multi-target Dijkstra over all 32 edge subsets and eight goal subsets of a four-vertex graph. It
compares distances, parents, and expanded rows against an independent enumeration of paths.

## References

- Yousef Saad,
  [_Iterative Methods for Sparse Linear Systems_](https://www-users.cse.umn.edu/~saad/IterMethBook_2ndEd.pdf), §3.4 —
  the compressed sparse row format.
- Arthur B. Kahn, "Topological sorting of large networks", _Communications of the ACM_ 5(11), 1962.
- Robert Tarjan, ["Depth-First Search and Linear Graph Algorithms"](https://doi.org/10.1137/0201010), 1972.
- Edsger W. Dijkstra, "A note on two problems in connexion with graphs", _Numerische Mathematik_ 1, 1959.
- Robert W. Floyd, "Algorithm 97: Shortest path", _Communications of the ACM_ 5(6), 1962.
- [petgraph](https://docs.rs/petgraph) and the [Boost Graph Library](https://www.boost.org/libs/graph) — algorithms
  written against a minimal capability rather than one layout, which is what `Adjacency` is here.

## License

MIT © Alberto Schiabel. See [LICENSE](../LICENSE).

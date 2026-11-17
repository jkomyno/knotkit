# `@knotkit/problem-road-network`

Seeded shortest-path queries over two real road networks from the 9th DIMACS Implementation Challenge, answered by
`@knotkit/graph`'s `dijkstra` over injected storage layouts and measured against a hand-written Dijkstra that shares no
algorithm code with it.

This package is **private, never published, and never built**. It exists to run a published Knotkit structure on the
graph shape a routing caller actually holds, instead of on the synthetic graphs the package's own micro-benchmarks
build.

## Origin

The problem and the data come from the
[9th DIMACS Implementation Challenge on shortest paths](http://www.diag.uniroma1.it/~challenge9/), whose instances are
still the standard road-network testbed for shortest-path research. Two networks are vendored from it:

- `fixtures/rome99.gr` is the directed road network of the city of Rome in 1999: 3,353 vertices and 8,870 edges,
  contributed by Gianni Storchi and Paolo Dell'Olmo of the University of Rome "La Sapienza" and Monica Gentili of the
  University of Salerno, and converted to the challenge format by Umberto Ferraro Petrillo.
- `fixtures/USA-road-d.NY.gr.gz` is the New York distance network: 264,346 vertices and 733,846 edges, derived from the
  UA Census 2000 TIGER/Line files of the U.S. Census Bureau and assembled by Dominik Schultes at the University of
  Karlsruhe in October 2005.

Neither file is modified. The New York one stays gzipped with the 2006 timestamp the challenge packaged it at, and the
fixture loader decompresses it with `node:zlib`. [`fixtures/PROVENANCE.md`](./fixtures/PROVENANCE.md) records the exact
archive captures the bytes came from, the challenge's public-domain statement, and the warning that its own download
page makes about the data.

That warning matters for how a result here reads. The challenge states that "the data has numerous errors, in particular
gaps in major highways and bridges", and that this "may result in routes that are very different from reality". A path
this package returns is a shortest path through the file. It is not a driving route.

The problem is worth running because a road network is the opposite shape from the package's random graphs. Both files
average under three edges per vertex and carry integer metre weights up to 36,946, and one source reaches every one of
New York's 264,346 real vertices. That is where a per-relaxation cost shows up and a micro benchmark's synthetic input
hides it.

## Usage

```ts
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { dijkstra, path } from '@knotkit/graph'
import { buildRoadGraph, parseRoadNetwork, ROAD_NETWORK_PRESETS } from '@knotkit/problem-road-network'

const text = gunzipSync(readFileSync('fixtures/USA-road-d.NY.gr.gz')).toString('utf8')
const network = parseRoadNetwork(text)
const graph = buildRoadGraph(network, ROAD_NETWORK_PRESETS['compressed-sparse-row'])

const routes = dijkstra(graph, { sources: [62_454], target: 102_586 })

routes.distance[102_586] // 592782 metres
path(routes, 102_586)?.length // 468 vertices, source first
```

`parseRoadNetwork(text)` reads the DIMACS `.gr` format: `c` comment lines, one `p sp n m` header, then `m` lines of
`a u v w`. Vertices keep the file's labels. `vertexCount` is `n + 1` and vertex `0` is isolated, so a source or a target
is the number the file writes, with no arithmetic at the call site. Edges stay in file order with repeated pairs as
separate entries, which both files contain: 11 in Rome and 3,746 in New York. Weights are metres, so every value is a
non-negative integer that a `Float64Array` holds exactly and every distance sum stays exact.

`buildRoadGraph(network, layout)` is the only place that turns a network into a graph. It fixes `directed` and
`weighted` because a road segment runs one way and its weight is a length, and it takes `parallelEdges` from the layout,
so a layout that cannot store a repeated edge is only ever handed a network that has none.

The parser rejects a self-loop, an endpoint outside `1..n`, and a negative weight. It also rejects an edge list that is
shorter or longer than the header declares, so a truncated file fails at load instead of producing a smaller graph.

## Injected layouts

A search takes its storage from a `RoadGraphLayout` row, never from a name. The preset table states every row's facts,
and `layoutsFor` filters on those facts:

| `kind`                  | Maps onto `GRAPH_LAYOUTS` | Keeps repeated edges | Largest weighted vertex count |
| ----------------------- | ------------------------- | -------------------- | ----------------------------: |
| `compressed-sparse-row` | yes                       | yes                  |                  `2 ^ 31 - 1` |
| `adjacency-list`        | yes                       | yes                  |                  `2 ^ 31 - 1` |
| `adjacency-matrix`      | yes                       | no                   |                         5,792 |

```ts
import { layoutsFor } from '@knotkit/problem-road-network'

layoutsFor({ vertexCount: 3_354, hasParallelEdges: true }) // packed rows and the list
layoutsFor({ vertexCount: 264_347, hasParallelEdges: false }) // still no matrix
```

Neither vendored network reaches the matrix, for two separate reasons. Both files contain a repeated edge, and a matrix
has one cell per vertex pair with nowhere to put a second copy. New York also fails on memory on its own: one weight per
pair is `8 * 264,346 ** 2` bytes, about 559 GB, which is over two thousand times the package's `GRAPH_MAX_MATRIX_BYTES`.
Rome would fit the memory bound at about 86 MB, so the repeated-edge fact is the one that excludes it, and the vertex
bound is the one that would exclude New York even in a simple graph. `__tests__/unit/layouts.test.ts` exercises both
bounds separately.

## Correctness

Run the suites independently:

```bash
bun --bun run --filter @knotkit/problem-road-network test:unit
bun --bun run --filter @knotkit/problem-road-network test:integration
bun --bun run --filter @knotkit/problem-road-network bench
```

Six checks run over the two vendored networks, and each one shares no code with the thing it judges.

1. `baselineDijkstra` in `src/baseline-dijkstra.ts` builds its own compressed rows and walks them with its own binary
   heap and decrease-key table. It shares no algorithm code with `@knotkit/graph`, only the parsed columns and the
   vertex guard. Every conformance query compares the package's distances against it. Parents are excluded from that
   comparison on purpose: two heaps that break an equal-distance tie differently produce two valid parent arrays, so the
   search compares what is actually unique.
2. `distanceViolations` in `__tests__/support/optimality.ts` proves an answer rather than comparing it. It checks that
   no edge offers a shorter route than the one reported, and that every reported distance is the weight sum of a real
   path along the parent column. Both directions together mean the answer is exactly the shortest-distance function, and
   neither is a second Dijkstra, so a defect the baseline and the package share still fails. It runs on the whole New
   York sweep and on every Rome source.
3. Bellman-Ford in `__tests__/unit/helpers/bellman-ford.ts` relaxes every edge until a pass changes nothing. It shares
   no code with either Dijkstra. Three seeded Rome sources are checked against both.
4. Six New York source-target distances are recorded in `__tests__/dataset/conformance.test.ts` and asserted on every
   run. The suite re-derives the pairs from seed `0x5eed` and checks that they match the recorded table, so the pins are
   a seed's output rather than a hand-picked list. A whole-network sweep from vertex `1` pins the reached count
   (264,346, everything but the isolated vertex `0`) and the sum of all distances.
5. Every layout pair is compared byte for byte, distances and parents, on six New York queries and on both Rome sweeps.
   The package guarantees this because every layout walks a vertex's neighbors in the same order.
6. `fast-check` generates small directed weighted networks with repeated edges, and compares the package, the baseline,
   and Bellman-Ford from one to three sources. It also proves every generated answer with `distanceViolations`, and
   checks that a target-bounded search reports every vertex closer than the target at the distance the whole search
   gives it, which is the check a search that returns only the target would fail.

A target-bounded search settles vertices in non-decreasing distance order until the target is final, so it stops at a
point the heap chooses among vertices at the target's own distance. Two heaps can stop in different places, which is why
the conformance suite compares every distance strictly below the target and the target's own distance, and why a vertex
at exactly the target's distance may carry a distance in one run and `Infinity` in the other. The pinned sweep carries
no target, so it compares whole arrays.

The whole run is seeded and budget-bound, never timeout-driven. The numbers are fixed: six New York queries, three Rome
sources, and a seed for every draw. On the benchmark machine the whole `test` script takes about 3 seconds, most of it
decompressing New York and answering its New York queries.

## Benchmarks

The benchmark parses both networks and builds every structure before timing anything, so a search row measures a search
and a construction row measures a construction. Every row replays seed `0x5eed`: the single-source rows start at vertex
`1425` on Rome and `62,454` on New York, and the target rows run to `789` and `102,586`. Counts are fixed at 50 measured
iterations plus five warmups for Rome, and five plus one for New York. No row is timeout-limited.

These figures are historical. Re-run `bun --bun run --filter @knotkit/problem-road-network bench` on the target hardware
before using them for a runtime decision. Times are arithmetic means in milliseconds, lower is better, and each cell is
the median of three consecutive runs.

The machine is an Apple M1 Pro with 10 cores on macOS 14.4.1, running Bun 1.4.0 on JavaScriptCore. It was **loaded**
during the runs, with a load average between 6 and 10, so the absolute times are inflated and the medians carry a
spread: across the three runs, New York's single-source packed-rows row ranged from 145 to 153 ms, its adjacency-list
row from 181 to 232 ms, and its target row from 51 to 73 ms. One earlier run of the same harness reached 330 ms on that
packed-rows row, which is the machine drifting, not the search. The rows within a run share the noise and the gaps below
are several times wider than the spread, but treat the numbers as one machine's evidence about the shape of the cost.

Vitest's module runner also warns on the New York rows that `@knotkit/graph` reads its own internal validation exports
too often during the timed call. That adds per-relaxation overhead the hand-written baseline does not pay, so the
package rows are if anything worse than the code's own cost. No profile was taken to size that overhead.

### Rome, 3,354 vertices and 8,870 edges

| Row                                   | Hand-written (ms) | `compressed-sparse-row` (ms) | `adjacency-list` (ms) |
| ------------------------------------- | ----------------: | ---------------------------: | --------------------: |
| Build from the parsed columns         |             0.089 |                        0.446 |                  3.21 |
| `dijkstra` from one source            |             0.336 |                        1.512 |                 1.703 |
| `dijkstra` to one target, then `path` |             0.327 |                        1.436 |                 1.599 |

### New York, 264,347 vertices and 733,846 edges

| Row                                   | Hand-written (ms) | `compressed-sparse-row` (ms) | `adjacency-list` (ms) |
| ------------------------------------- | ----------------: | ---------------------------: | --------------------: |
| Build from the parsed columns         |              3.87 |                         38.7 |                   262 |
| `dijkstra` from one source            |              35.2 |                        147.4 |                 193.7 |
| `dijkstra` to one target, then `path` |              12.4 |                         62.1 |                  71.4 |

At both sizes the two layouts sit within about 1.3 times of each other, and both sit four to five and a half times above
the hand-written floor. The gap to the floor is therefore mostly the work `dijkstra` does around each relaxation, not
the storage layout the row names. That is an inference from the two tables, not a profile. Construction separates the
layouts much more sharply: on New York, packed rows build in about a seventh of the list's time, because the list
allocates one growable array per non-empty row. Both package rows also validate every edge as they go, which the
hand-written build does not, so the build gap to the floor column measures more than storage alone.

## Layout

```text
fixtures/    two challenge networks and their provenance record
src/
  road-network.ts   DIMACS `.gr` parser and the parsed network shape
  road-graph.ts     network plus layout to a `@knotkit/graph` graph
  injection.ts      the layout contract and the shape that selects layouts
  injectables.ts    the preset table and the filter over it
  baseline-dijkstra.ts  the hand-written baseline, rows and search
  internal/         the scalar scanner and the vertex guard
__tests__/
  unit/       parser, baseline, presets, and fast-check properties
  dataset/    provenance guards and the conformance sweep over both networks
  bench/      construction, single-source, and target-bounded rows
```

## License

[MIT](../../LICENSE). The two vendored networks are in the public domain under the challenge's terms; see
[`fixtures/PROVENANCE.md`](./fixtures/PROVENANCE.md).

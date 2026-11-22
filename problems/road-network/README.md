# `@knotkit/problem-road-network`

Seeded shortest-path queries over two real road networks from the 9th DIMACS Implementation Challenge, answered by
`knotkit/graph`'s `dijkstra` over injected storage layouts and measured against a hand-written Dijkstra that shares no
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
average under three edges per vertex and carry positive integer weights, up to 12,711 metres in Rome and 36,946 in New
York's own units, and one source reaches every one of New York's 264,346 real vertices. That is where a per-relaxation
cost shows up and a micro benchmark's synthetic input hides it.

## Usage

The package is never built, so the examples import its source. Run them from `problems/road-network` with Bun, under the
`@knotkit/source` condition so `knotkit/graph` also resolves to its source rather than to a build:
`bun --conditions=@knotkit/source example.ts`.

```ts
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { dijkstra, path } from 'knotkit/graph'
import { buildRoadGraph, parseRoadNetwork, ROAD_NETWORK_PRESETS } from './src/index.ts'

const text = gunzipSync(readFileSync('fixtures/USA-road-d.NY.gr.gz')).toString('utf8')
const network = parseRoadNetwork(text)
const graph = buildRoadGraph(network, ROAD_NETWORK_PRESETS['compressed-sparse-row'])

const routes = dijkstra(graph, { sources: [62_454], target: 102_586 })

routes.distance[102_586] // 592782, in the file's own units
path(routes, 102_586)?.length // 468 vertices, source first
```

`parseRoadNetwork(text)` reads the DIMACS `.gr` format: `c` comment lines, one `p sp n m` header, then `m` lines of
`a u v w`. Vertices keep the file's labels. `vertexCount` is `n + 1` and vertex `0` is isolated, so a source or a target
is the number the file writes, with no arithmetic at the call site. Edges stay in file order with repeated pairs as
separate entries, which both files contain: 11 in Rome and 3,746 in New York. Weights are the file's integers, unscaled.
Rome's header declares them physical distances in metres. New York's header names no unit, so its weights and distances
are quoted here in the file's own units, with no conversion. Every weight is a non-negative safe integer that a
`Float64Array` holds exactly, and a distance stays exact while its sum stays within `Number.MAX_SAFE_INTEGER`, which
both files are far inside.

`buildRoadGraph(network, layout)` is the only place that turns a network into a graph. It fixes `directed` and
`weighted` because a road segment runs one way and its weight is a length, and it takes `parallelEdges` from the layout,
so a layout that cannot store a repeated edge is only ever handed a network that has none. When such a layout is handed
a repeated pair anyway, the build throws instead of returning a graph with a road missing: `knotkit/graph` reports
`PARALLEL_EDGE` for a pair repeated at two weights, and this package reports its own `PARALLEL_EDGE` for a pair repeated
at one weight, which the matrix would otherwise merge silently.

The parser rejects a self-loop, an endpoint outside `1..n`, a negative weight, and a record tag that runs into its first
field, such as `psp` or `a1`. It also rejects an edge list that is shorter or longer than the header declares, so a
truncated file fails at load instead of producing a smaller graph, and a header that declares more edges than the text
after it can hold at eight characters per record, so a truncated file cannot reserve more memory than its records
justify.

### Terminal demo

Run the six-stop Rome tour or select **Visit six stops in New York** or **Compare layouts on a single route**.

```sh
bun run demo:problem:road-network
```

![Road lengths along the 42-road shortest path through Rome, 24,652 metres in total; the five longest roads, all in the second half, cover half the distance](./figures/rome-shortest-path.png)

The single-route scenario runs Dijkstra on the [Rome fixture](./fixtures/PROVENANCE.md) from vertex 1425 to 789. Packed
rows and adjacency lists both find a route of 24,652 metres. The network has parallel edges, so the weighted matrix
cannot represent the input faithfully.

## Multi-goal routing

Given a depot and nearby stops, find the shortest round trip along the roads. First compute the distance for each
**ordered** pair of stops. For example, Rome's 1425 → 1602 costs 683 metres, and the reverse costs 1,739 metres. Then
enumerate the visit orders from the depot and back, using those directed distances. The tour solver supports two to nine
stops. A leg can pass through other scheduled stops, and the solver returns no tour if it cannot visit every stop and
return. The experiment follows the distance-table reduction used in
[AIC's multi-goal planning project](https://www.aic.fel.cvut.cz/projects/multi-goal-task-motion-planning).

![For six stops in Rome, multi-target search settles 2,197 vertex visits against 5,803 point-to-point and 20,118 for one full search per stop, and runs 6 searches instead of 30](./figures/rome-multi-goal-routing.png)

| Packed-rows distance-table strategy | Searches | Rome settled vertex visits | New York settled vertex visits |
| ----------------------------------- | -------: | -------------------------: | -----------------------------: |
| `point-to-point`                    |       30 |                      5,803 |                        112,295 |
| `full-source`                       |        6 |                     20,118 |                      1,586,076 |
| `multi-target`                      |        6 |                      2,197 |                         41,668 |

Both cases use six nearby stops pinned in `__tests__/support/routing-stops.ts`. Counting the same vertex again for each
search, multi-target settles 62% fewer vertex visits than point-to-point on Rome and 63% fewer on New York. The dataset
test compares each strategy's 36 distances to the independent hand-written Dijkstra. The shortest tours cost 8,276
metres in Rome and 397,801 in the New York file's units. The Rome chart sets each strategy's settled vertex visits
beside the number of searches it runs.

To measure the complete distance table on both fixtures, excluding graph construction, visit counting, and tour search:

```sh
bun --bun run --filter @knotkit/problem-road-network bench stop-routing
```

Multi-target search was fastest in all three Vitest runs on an Apple M1 Pro with Bun 1.4.4. Point-to-point took 2.7–2.9×
as long in Rome and 2.0–6.6× as long in New York, comparing the mean times within each run. Vitest reported
module-runner overhead on edge-cost checks. The settled counts above measure search work independently of timing and
runner overhead.

## Injected layouts

A search takes its storage from a `RoadGraphLayout` row, never from a name. The preset table states every row's facts,
and `layoutsFor` filters on those facts:

| `kind`                  | Maps onto `__GRAPH_LAYOUTS` | Keeps repeated edges | Largest weighted vertex count |
| ----------------------- | --------------------------- | -------------------- | ----------------------------: |
| `compressed-sparse-row` | yes                         | yes                  |                  `2 ^ 31 - 1` |
| `adjacency-list`        | yes                         | yes                  |                  `2 ^ 31 - 1` |
| `adjacency-matrix`      | yes                         | no                   |                         5,792 |

```ts
import { layoutsFor } from './src'

layoutsFor({ vertexCount: 3_354, hasParallelEdges: true }) // packed rows and the list
layoutsFor({ vertexCount: 264_347, hasParallelEdges: false }) // still no matrix
```

A `vertexCount` that is not a non-negative safe integer selects no layout, because every factory rejects it.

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
   heap and decrease-key table. It shares no algorithm code with `knotkit/graph`, only the parsed columns and the vertex
   guard. Every conformance query compares the package's distances against it. Parents are excluded from that comparison
   on purpose: two heaps that break an equal-distance tie differently produce two valid parent arrays, so the search
   compares what is actually unique.
2. `distanceViolations` in `__tests__/support/optimality.ts` proves an answer rather than comparing it. It checks that
   every source is at zero, that no edge offers a shorter route than the one reported, and that every reported distance
   is the weight sum of a real path along the parent column from a declared source. Together they mean the answer is
   exactly the shortest-distance function, and none is a second Dijkstra, so a defect the baseline and the package share
   still fails. It runs on the whole New York sweep and on every Rome source.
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

The fixture queries are seeded and budget-bound, never timeout-driven: six New York queries and three Rome sources, each
drawn from a recorded seed. The `fast-check` properties are not fixed-seed. Each run draws fresh networks at a fixed
`numRuns`, and a failure prints the seed and path that replay it. On the benchmark machine the whole `test` script takes
about 3 seconds, most of it decompressing New York and answering its New York queries.

## Benchmarks

The benchmark parses both networks and builds every structure before timing anything, so a search row measures a search
and a construction row measures a construction. Every row replays seed `0x5eed`: the single-source rows start at vertex
`1425` on Rome and `62,454` on New York, and the target rows run to `789` and `102,586`. Counts are fixed at 50 measured
iterations plus five warmups for Rome, and five plus one for New York. No row is timeout-limited.

These figures are historical. Re-run `bun --bun run --filter @knotkit/problem-road-network bench` on the target hardware
before using them for a runtime decision. They were measured on the tree of the commit that last edited these tables,
with `bun --bun run bench --reporter=verbose` from this directory. Times are arithmetic means in milliseconds, lower is
better, and each cell is the median of three consecutive runs.

The machine is an Apple M1 Pro with 10 cores on macOS 14.4.1, running Bun 1.4.0 on JavaScriptCore. It was not idle
during the runs, with a load average between 3.5 and 3.8, so the medians carry a spread: across the three runs, New
York's single-source packed-rows row ranged from 78.4 to 81.2 ms, its adjacency-list row from 79.0 to 80.9 ms, and its
packed-rows build from 21.4 to 24.6 ms. The rows within a run share the noise, but treat the numbers as one machine's
evidence about the shape of the cost.

Vitest's module runner also warns on the New York rows that `knotkit/graph` reads its own internal validation exports
too often during the timed call: `assertEdge` in the build rows and `assertCost` in the search rows. That adds per-edge
and per-relaxation overhead the hand-written baseline does not pay, so the package rows are if anything worse than the
code's own cost. No profile was taken to size that overhead.

### Rome, 3,354 vertices and 8,870 edges

| Row                                   | Hand-written (ms) | `compressed-sparse-row` (ms) | `adjacency-list` (ms) |
| ------------------------------------- | ----------------: | ---------------------------: | --------------------: |
| Build from the parsed columns         |             0.038 |                        0.255 |                 0.342 |
| `dijkstra` from one source            |             0.310 |                        1.008 |                 0.958 |
| `dijkstra` to one target, then `path` |             0.299 |                        0.865 |                 0.910 |

### New York, 264,347 vertices and 733,846 edges

| Row                                   | Hand-written (ms) | `compressed-sparse-row` (ms) | `adjacency-list` (ms) |
| ------------------------------------- | ----------------: | ---------------------------: | --------------------: |
| Build from the parsed columns         |              2.41 |                         21.9 |                  27.0 |
| `dijkstra` from one source            |              27.1 |                         79.0 |                  79.4 |
| `dijkstra` to one target, then `path` |              10.5 |                         28.3 |                  28.0 |

On every search row the two layouts sit within about 6 percent of each other, and both sit 2.7 to 3.3 times above the
hand-written floor. The gap to the floor is therefore mostly the work `dijkstra` does around each relaxation, not the
storage layout the row names. That is an inference from the two tables, not a profile. Construction separates the
layouts more: packed rows build in 75 to 81 percent of the list's time, on Rome and on New York. No profile was taken to
attribute that difference either. Both package rows also validate every edge as they go, which the hand-written build
does not, so the build gap to the floor column measures more than storage alone.

## Layout

```text
fixtures/    two challenge networks and their provenance record
src/
  road-network.ts   DIMACS `.gr` parser and the parsed network shape
  road-graph.ts     network plus layout to a `knotkit/graph` graph
  injection.ts      the layout contract and the shape that selects layouts
  injectables.ts    the preset table and the filter over it
  baseline-dijkstra.ts  the hand-written baseline, rows and search
  internal/         the scalar scanner and the input guards
__tests__/
  unit/       parser, baseline, presets, and fast-check properties
  dataset/    provenance guards and the conformance sweep over both networks
  bench/      construction, single-source, and target-bounded rows
```

## License

[MIT](../../LICENSE). The two vendored networks are in the public domain under the challenge's terms; see
[`fixtures/PROVENANCE.md`](./fixtures/PROVENANCE.md).

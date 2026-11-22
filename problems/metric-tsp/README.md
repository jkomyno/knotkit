# `@knotkit/problem-metric-tsp`

Metric traveling salesperson: one exact solver and three approximations over complete distance graphs built through
`knotkit/graph`'s factories. Held-Karp returns the shortest tour, the MST walk returns a tour provably within twice it
when the rounded distances satisfy the triangle inequality, and closest and farthest insertion return cheap tours with
no bound.

This package is **private, never published, and never built**. It exists to measure a published Knotkit graph layout
inside a workload where every vertex is adjacent to every other, and to check four traveling-salesperson solvers against
the TSPLIB library's known optima.

## Origin

The problem is a port of
[`jkomyno/algorithms-hw2` at commit `5ff4cfd`](https://github.com/jkomyno/algorithms-hw2/tree/5ff4cfda8cf1e23bb693034746938f545ac34952),
an assignment the author wrote as a university student. The 13 TSPLIB instances in [`fixtures/`](./fixtures) are the
files that repository benchmarked. Their original MIT notice is preserved in
[`fixtures/LICENSE.algorithms-hw2`](./fixtures/LICENSE.algorithms-hw2).

The port takes four algorithms from that repository: bitmask Held-Karp, the Prim-plus-preorder MST 2-approximation, and
closest and farthest insertion. It takes the distance rules too: `EUC_2D` rounds the Euclidean distance to the nearest
integer, and `GEO` converts degrees and decimal minutes to radians, takes the great-circle distance in kilometres, adds
one, and truncates. The assignment's simulated annealing experiment is not ported, because the layout question this
package asks is about the tree walk and annealing would add randomness without changing it.

The optimal lengths do not come from that repository: it recorded heuristic results, not optima. They are the TSPLIB95
library's published optima for the same instances, computed with the same distance rules, and they live in
[`__tests__/support/fixtures.ts`](./__tests__/support/fixtures.ts) as the test oracle.

Two things in this package share a name with, and differ from, the port in `problems/tsp`. Its `farthestInsertion`
starts from the farthest pair and returns a bare tour; this one draws its start from the caller's random source and
returns the tour with its length, following the upstream assignment. Its TSPLIB decoder requires `TYPE`; this one
decodes `EUC_2D` and `GEO` from coordinates and ignores `TYPE`. Both divergences are deliberate: this package measures
the graph walk, and the older problem measures an evolutionary search over a different fixture set.

## Usage

An instance answers `distance(from, to)` from a dense table that stays inside the package, and holds the same values as
a complete `knotkit/graph` graph behind a frozen view with only the read members, so no caller can change what a solver
reads. Every solver takes the instance, and the two heuristics take a caller-owned random source for their starting
vertex.

```ts
// Run from problems/metric-tsp: the package is private and has no entrypoint to import by name.
import { readFileSync } from 'node:fs'
import { splitmix32 } from 'knotkit/prng'
import {
  METRIC_TSP_GRAPH_PRESETS,
  farthestInsertion,
  heldKarp,
  metricTspInstance,
  mstWalk,
  parseTsplib,
} from './src/index.ts'

const instance = metricTspInstance({
  ...parseTsplib(readFileSync('fixtures/burma14.tsp', 'utf8')),
  graph: METRIC_TSP_GRAPH_PRESETS['compressed-sparse-row'],
})

heldKarp(instance) // { tour, length }: the exact shortest tour, up to 18 vertices
mstWalk(instance) // { tour, length, mstWeight }: the tree and the walk it bounds
farthestInsertion(instance, { random: splitmix32(42) }) // { tour, length }
instance.distance(0, 1) // 153: one entry of the distance table
```

`parseTsplib(text)` decodes the `EUC_2D` and `GEO` subset of the TSPLIB format: a `NAME`, a `DIMENSION`, an
`EDGE_WEIGHT_TYPE`, and one `NODE_COORD_SECTION`, each at most once. Vertex ids must be dense, and rows may arrive in
any order. `tourLength(instance, tour)` validates that a tour is a permutation and sums its closed walk.

### Terminal demo

Compare extra travel distance with the time each solver spends finding a tour.

```sh
bun run demo:problem:metric-tsp
```

![One row per solver, labelled with its median solve time: Held–Karp 12.5 milliseconds, the three heuristics about 2.3 to 2.6 microseconds. Ticks mark how far each tour lands above the exact 6,859-unit tour across 200 seeds, with height proportional to the share of seeds. Farthest insertion is exact from 45 seeds and at most 3.25% longer; closest insertion lands 4.05% to 12.44% above; the tree walk always lands 13.54% above.](./figures/distance-and-time.png)

Both insertion runs on [TSPLIB ulysses16](./fixtures/ulysses16.tsp) start from seed 42. Farthest insertion matches the
exact 6,859-unit tour on this instance from that seed. The figure repeats both insertion heuristics from 200 seeds:
farthest insertion finds the exact tour from 45 of them and is never more than 3.25% longer. Held–Karp takes
`O(n² · 2ⁿ)` time. Both insertion heuristics take `O(n²)` and can return longer tours.

The solve times in the row labels are the median of the p50 solve times from three Bun 1.4.4 processes on an Apple M1
Pro running macOS 14.4.1. Each row warms up for 300 ms and samples for 1,000 ms, with instance setup outside the timer.
Reproduce the measurement from this directory with
`bun --bun run bench -t 'demo solvers on ulysses16' --reporter=verbose`.

## Solvers and budgets

| Solver                                   | Result                          | Cost         | Guarantee                  |
| ---------------------------------------- | ------------------------------- | ------------ | -------------------------- |
| `heldKarp`                               | exact shortest tour             | `O(2ⁿ · n²)` | optimal                    |
| `mstWalk`                                | Prim tree, then a preorder walk | `O(n²)`      | at most twice the optimum¹ |
| `farthestInsertion` / `closestInsertion` | greedy tour                     | `O(n²)`      | none                       |

¹ The bound needs the stored distances to satisfy the triangle inequality. Both TSPLIB rules round each edge on its own,
which can break it for points less than a unit or two apart: on the `EUC_2D` points `(0.8, 0.8)`, `(0.4, 0.8)`,
`(1, 0.8)`, `(0.4, 1)`, and `(0.8, 0.4)` the walk has length 3 and the optimum is 1. The dataset suite checks the bound
against each vendored fixture's known optimum.

Held-Karp keeps `2^(n - 1) × (n - 1)` distances, so it accepts at most `HELD_KARP_MAX_VERTEX_COUNT` (18) vertices and
throws `TOO_MANY_CITIES` above that. `n = 18` is an 18 MB table and well under a second; at `n = 22` the 352 MB
allocation, not the arithmetic, would dominate a call.

Every distance must stay at or below `floor(Number.MAX_SAFE_INTEGER / n)`, so any tour's summed length is an exact
integer; construction rejects a farther pair with `INVALID_COORDINATE`.

Instances are capped by their dense distance table, `METRIC_TSP_MAX_VERTEX_COUNT` (5,792) vertices. That bound covers
the table alone. At the cap, a built instance retains:

| Storage                       | Bytes                        | At 5,792 vertices |
| ----------------------------- | ---------------------------- | ----------------: |
| distance table                | `8 n²`                       |           256 MiB |
| `compressed-sparse-row` graph | `4 (n + 1) + 12 · n (n - 1)` |     about 384 MiB |
| `adjacency-list` graph        | at least the packed rows     |  at least 384 MiB |
| `adjacency-matrix` graph      | `8 n²`                       |           256 MiB |

Both sparse layouts store each undirected edge in both directions, a 4-byte neighbor id and an 8-byte weight per
direction; the adjacency list adds per-row bookkeeping and any spare row capacity. Construction peaks above the retained
total: this package passes the edge list to the factory as three typed-array columns, 16 bytes per edge or 256 MiB at
the cap, and the factory validates and copies those columns before building its rows. That peak has not been measured,
so size a worker or a browser tab from a measured run on the target runtime.

Both insertion heuristics draw their starting vertex from the injected source and then choose deterministically, so one
seed replays one tour. Choosing the start is one `uniformInt` selection, which usually reads one value but retries a
value in its rejection region. The upstream assignment recomputed each candidate's distance to the circuit from scratch,
which is `O(n³)`; this port keeps a running minimum and costs `O(n²)`. It also differs on the start's nearest neighbor:
upstream skipped every zero distance, so it passed over a distinct vertex whose distance rounds to zero, and this port
takes that vertex, since it is the nearest.

## Injected layouts

Every solver takes the same instance, and the instance holds its distance graph in one storage layout from
`knotkit/graph`. `mstWalk` is the solver that reads it: Prim takes one row per step through `graph.forEachNeighbor`, so
the layout is what changes between runs and the tour is what does not. Held-Karp and both heuristics read the dense
distance table and never touch the graph.

```ts
import { readFileSync } from 'node:fs'
import { METRIC_TSP_GRAPH_PRESETS, metricTspInstance, mstWalk, parseTsplib } from './src/index.ts'

const input = parseTsplib(readFileSync('fixtures/burma14.tsp', 'utf8'))
const instance = metricTspInstance({ ...input, graph: METRIC_TSP_GRAPH_PRESETS['adjacency-matrix'] })
mstWalk(instance).tour // the same tour every layout answers
```

`METRIC_TSP_GRAPH_PRESETS` is `knotkit/graph`'s own `__GRAPH_LAYOUTS` record, keyed by the `kind` the graph reports, so
a layout added to `__GRAPH_LAYOUTS` is enrolled in this package's suites without an edit here. The conformance sweep and
the property suite both assert that the MST walk's tour, length, and tree weight are identical on all three layouts.

## Correctness

Run the suites independently:

```bash
bun --bun run --filter @knotkit/problem-metric-tsp test:unit
bun --bun run --filter @knotkit/problem-metric-tsp test:integration
bun --bun run --filter @knotkit/problem-metric-tsp bench
```

The unit suite checks the distance rules against pinned values, TSPLIB decoding and its failure modes, instance
construction and its limits, tour validation, seeded insertion tours, the Held-Karp budget, and every layout. Generated
metric instances with one to nine vertices are compared against four independent oracles: a permutation search for the
optimum, Kruskal's algorithm for the tree weight, a table walk for every reported length, and a from-scratch `O(n³)`
insertion that must build the same tour as each heuristic, ties included.

The dataset suite pins all 13 fixtures by SHA-256 and graph shape, then checks four claims per instance:

1. Held-Karp equals the known optimum exactly on the two instances inside its budget, `burma14` and `ulysses16`.
2. Every tour is a permutation whose reported length matches the walk of its own tour, the MST walk stays between the
   optimum and twice it, and the tree weight is a lower bound on the optimum.
3. No heuristic beats the known optimum, which is what would happen if the distance rule or the recorded optimum were
   wrong.
4. On the fixtures of at most 150 vertices, both heuristics build exactly the tour the from-scratch insertion builds
   from the same start.

The conformance sweeps are fixed, not timeout-driven: the seed is `fixture.index + 1`, each fixture builds each layout
at most once, and the whole `test` run takes about 1.5 seconds under Bun and under Node.js 26.

## Benchmarks

Every graph and instance is built before its row is timed, and the insertion rows receive the seed `100`. Sampling is
time-bounded rather than iteration-counted, because one walk at `n = 100` is microseconds and a fixed count collected
too little to separate the layouts: 300 ms of warmup then 500 ms measured per layout row, 200 ms then 500 ms per
algorithm row, and 300 ms then 1,000 ms for the exact rows. The run quoted below reports a relative margin of error
between 0.2 and 1.7 percent on every row.

These figures are historical. Re-run `bun --bun run --filter @knotkit/problem-metric-tsp bench` on the target hardware
before using them for a runtime decision. Times are arithmetic means in milliseconds; lower is better. The default
reporter prints no table, so re-run with `--reporter=verbose` to read the samples behind these numbers.

Measured on an Apple M1 Pro, macOS 14.4.1, inside the Vitest bench runner under Bun 1.4.0 (JSC).

### MST walk by graph layout

| Layout                  | `n = 100` | `n = 442` |
| ----------------------- | --------: | --------: |
| `adjacency-matrix`      | **0.066** | **1.195** |
| `compressed-sparse-row` |     0.069 |     1.244 |
| `adjacency-list`        |     0.080 |     1.430 |

A complete graph is the matrix's home ground, and this is the one workload in the tree where it wins. Its usual penalty,
walking the absent pairs in every row, disappears when every pair is an edge, and a weighted matrix row is one
contiguous `Float64Array` with no offset indirection. `compressed-sparse-row` pays two array loads per neighbor instead
of one and finishes 4 to 5 percent behind. The adjacency list is 20 percent behind; its rows sit in one shared array of
neighbor ids and one of weights, as packed rows do, and these runs did not profile where the difference goes. All three
orderings held across three recorded runs.

### Tour construction by algorithm (`n = 100`, `kroA100`)

| Algorithm          | Mean (ms) |
| ------------------ | --------: |
| farthest insertion | **0.059** |
| closest insertion  |     0.061 |
| MST walk           |     0.072 |

The walk is the most expensive of the three because it pays an API call per vertex on top of its `O(n²)` row scans,
while both heuristics read the distance table directly. On the vendored fixtures and the dataset sweep's seeds, farthest
insertion lands between 1.00 and 1.14 times the known optimum, closest insertion between 1.08 and 1.23, and the MST walk
between 1.13 and 1.44. Only the walk carries a guarantee, and it costs the most, which is the trade this table prices.

### Exact solve by vertex count

| Instance              | Mean (ms) |
| --------------------- | --------: |
| `burma14`, `n = 14`   |      3.11 |
| `ulysses16`, `n = 16` |     14.29 |

Two more vertices cost 4.6 times as much: the state table grows from `2^13 × 13` to `2^15 × 15` cells, which is 4.3
times the work before the extra vertex widens the inner loop.

## Layout

```text
fixtures/    13 upstream TSPLIB instances and the upstream license
src/         distance rules, TSPLIB parser, instance factory, four solvers, injected layout table, errors
__tests__/
  unit/      pinned examples and fast-check properties
  dataset/   provenance guards and the 13-instance conformance sweep
  bench/     bounded layout, algorithm, and exact-solve benchmarks
```

## License

[MIT](../../LICENSE). The vendored fixtures retain their [upstream MIT notice](./fixtures/LICENSE.algorithms-hw2).

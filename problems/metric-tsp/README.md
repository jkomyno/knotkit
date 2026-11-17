# `@knotkit/problem-metric-tsp`

Metric traveling salesperson: one exact solver and three approximations over complete distance graphs built through
`@knotkit/graph`'s factories. Held-Karp returns the shortest tour, the MST walk returns a tour provably within twice it,
and closest and farthest insertion return cheap tours with no bound.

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

## Usage

An instance carries a dense distance table and the same values as a complete `@knotkit/graph` graph. Every solver takes
the instance, and the two heuristics take a caller-owned random source for their starting vertex.

```ts
import { splitmix32 } from '@knotkit/prng'
import {
  METRIC_TSP_GRAPH_PRESETS,
  farthestInsertion,
  heldKarp,
  metricTspInstance,
  mstWalk,
  parseTsplib,
} from '@knotkit/problem-metric-tsp'

const instance = metricTspInstance({
  ...parseTsplib(tsplibText),
  graph: METRIC_TSP_GRAPH_PRESETS['compressed-sparse-row'],
})

heldKarp(instance) // { tour, length }: the exact shortest tour, up to 18 vertices
mstWalk(instance) // { tour, length, mstWeight }: the tree and the walk it bounds
farthestInsertion(instance, { random: splitmix32(42) }) // { tour, length }
```

`parseTsplib(text)` decodes the `EUC_2D` and `GEO` subset of the TSPLIB format: a `NAME`, a `DIMENSION`, an
`EDGE_WEIGHT_TYPE`, and one `NODE_COORD_SECTION`. Vertex ids must be dense, and rows may arrive in any order.
`tourLength(instance, tour)` validates that a tour is a permutation and sums its closed walk.

## Solvers and budgets

| Solver                                   | Result                          | Cost         | Guarantee                 |
| ---------------------------------------- | ------------------------------- | ------------ | ------------------------- |
| `heldKarp`                               | exact shortest tour             | `O(2ⁿ · n²)` | optimal                   |
| `mstWalk`                                | Prim tree, then a preorder walk | `O(n²)`      | at most twice the optimum |
| `farthestInsertion` / `closestInsertion` | greedy tour                     | `O(n²)`      | none                      |

Held-Karp keeps `2^(n - 1) × (n - 1)` distances, so it accepts at most `HELD_KARP_MAX_VERTEX_COUNT` (18) vertices and
throws `TOO_MANY_CITIES` above that. `n = 18` is an 18 MB table and well under a second; `n = 22` would be 352 MB and
minutes. Instances themselves are capped by their dense table, `METRIC_TSP_MAX_VERTEX_COUNT` (5,792) vertices.

Both insertion heuristics draw their starting vertex from the injected source and then choose deterministically, so one
seed replays one tour. The upstream assignment recomputed each candidate's distance to the circuit from scratch, which
is `O(n³)`; this port keeps a running minimum, makes the same choices, and costs `O(n²)`.

## Injected layouts

Every solver takes the same instance, and the instance holds its distance graph in one storage layout from
`@knotkit/graph`. `mstWalk` is the solver that reads it: Prim takes one row per step through `graph.forEachNeighbor`, so
the layout is what changes between runs and the tour is what does not. Held-Karp and both heuristics read the dense
distance table and never touch the graph.

```ts
import { METRIC_TSP_GRAPH_PRESETS, metricTspInstance, mstWalk } from '@knotkit/problem-metric-tsp'

const instance = metricTspInstance({ ...input, graph: METRIC_TSP_GRAPH_PRESETS['adjacency-matrix'] })
mstWalk(instance).tour // the same tour every layout answers
```

`METRIC_TSP_GRAPH_PRESETS` is keyed by the `kind` the graph reports and holds `@knotkit/graph`'s own factories, so a
layout added to `GRAPH_LAYOUTS` is enrolled in this package's suites by adding one entry. The conformance sweep and the
property suite both assert that the MST walk's tour, length, and tree weight are identical on all three layouts.

## Correctness

Run the suites independently:

```bash
bun --bun run --filter @knotkit/problem-metric-tsp test:unit
bun --bun run --filter @knotkit/problem-metric-tsp test:integration
bun --bun run --filter @knotkit/problem-metric-tsp bench
```

The unit suite checks the distance rules against pinned values, TSPLIB decoding and its failure modes, instance
construction and its limits, tour validation, seeded insertion tours, the Held-Karp budget, and every layout. Generated
metric instances with one to eight vertices are compared against three independent oracles: a permutation search for the
optimum, Kruskal's algorithm for the tree weight, and a table walk for every reported length.

The dataset suite pins all 13 fixtures by SHA-256 and graph shape, then checks three claims per instance:

1. Held-Karp equals the known optimum exactly on the two instances inside its budget, `burma14` and `ulysses16`.
2. Every tour is a permutation whose reported length matches the walk of its own tour, the MST walk stays between the
   optimum and twice it, and the tree weight is a lower bound on the optimum.
3. No heuristic beats the known optimum, which is what would happen if the distance rule or the recorded optimum were
   wrong.

The conformance sweeps are fixed, not timeout-driven: the seed is `fixture.index + 1`, each fixture builds each layout
at most once, and the whole `test` run takes about 1.5 seconds under Bun and under Node.js 26.

## Benchmarks

The benchmark loads `kroA100` and `pcb442` once per layout before timing, and passes the seed `100` to the insertion
rows. Layout rows run 200 warmup iterations and 50 measured ones, the algorithm comparison 50 and 50, and the
exponential rows 3 and 10.

These figures are historical. Re-run `bun --bun run --filter @knotkit/problem-metric-tsp bench` on the target hardware
before using them for a runtime decision. Times are arithmetic means in milliseconds; lower is better. The default
reporter prints no table, so re-run with `--reporter=verbose` to read the samples behind these numbers.

Measured on an Apple M1 Pro, macOS 14.4.1, inside the Vitest bench runner under Bun 1.4.0 (JSC).

### MST walk by graph layout

| Layout                  | `n = 100` | `n = 442` |
| ----------------------- | --------: | --------: |
| `adjacency-matrix`      | **0.059** |     1.341 |
| `compressed-sparse-row` |     0.067 | **1.241** |
| `adjacency-list`        |     0.107 |     1.406 |

A complete graph is the matrix's home ground, and this is the one workload in the tree where it is competitive. Its
usual penalty, walking the absent pairs in every row, disappears when every pair is an edge, and a weighted matrix row
is a contiguous `Float64Array` with no offset indirection. `compressed-sparse-row` stays within 3 to 13 percent of it at
`n = 100` and swaps places with it at `n = 442`, so the two are a tie at this granularity. The adjacency list is the
slowest layout in every recorded run: one typed array per row means one object hop per vertex, and although a complete
row gives that hop `n` neighbors to amortize, it still costs more than a contiguous row. That gap is much smaller than
`@knotkit/graph`'s own search benchmark shows at 1.3 edges per vertex, where a row is too short to hide the same hop.

### Tour construction by algorithm (`n = 100`, `kroA100`)

| Algorithm          | Mean (ms) |
| ------------------ | --------: |
| farthest insertion | **0.058** |
| closest insertion  |     0.062 |
| MST walk           |     0.076 |

The walk is the most expensive of the three because it pays an API call per vertex on top of its `O(n²)` row scans,
while both heuristics read the distance table directly. On the vendored fixtures and the dataset sweep's seeds, farthest
insertion lands between 1.00 and 1.14 times the known optimum, closest insertion between 1.08 and 1.23, and the MST walk
between 1.14 and 1.44. Only the walk carries a guarantee, and it costs the most, which is the trade this table prices.

### Exact solve by vertex count

| Instance              | Mean (ms) |
| --------------------- | --------: |
| `burma14`, `n = 14`   |      3.02 |
| `ulysses16`, `n = 16` |     14.62 |

Two more vertices cost 4.8 times as much: the table grows from `2^13 × 13` to `2^15 × 15` cells, which is 4.3 times the
work before the extra inner-loop width.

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

# `@knotkit/problem-min-cut`

Global minimum cut for connected, undirected, unweighted multigraphs, implemented with classic Karger and recursive
Karger–Stein over injected `knotkit/disjoint-set` layouts.

This package is **private, never published, and never built**. It exists to exercise published Knotkit structures inside
a real randomized graph workload.

## Origin

The problem is a port of
[`jkomyno/algorithms-hw3` at commit `80d1368`](https://github.com/jkomyno/algorithms-hw3/tree/80d1368442196017615f0824db4503d8c35d7606),
an assignment the author wrote as a university student. The 40 input/output pairs in [`fixtures/`](./fixtures) come from
that repository. The inputs use that repository's 1-based symmetric adjacency-list format, and the outputs record the
expected cut sizes. Their original MIT notice is preserved in
[`fixtures/LICENSE.algorithms-hw3`](./fixtures/LICENSE.algorithms-hw3).

The port deliberately keeps graph construction local to this problem. No second package needs an unweighted multigraph
contract yet, so promoting one would make a shared abstraction precede its use cases.

## Usage

Randomness and the top-level trial budget are mandatory. Reusing a seed replays the same contractions.

```ts
import { splitmix32 } from 'knotkit/prng'
import { FailureProbability, estimateKargerSteinTrials, graphFromEdges, kargerStein } from './src'

const graph = graphFromEdges(4, [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 0],
])
const trials = estimateKargerSteinTrials(graph.vertexCount, FailureProbability.make(0.001))
const result = kargerStein(graph, { trials, random: splitmix32(42) })

result.cutSize // 2
result.partitions // vertex 0 is always in the first side
result.discoveryTrial // 1-based trial that first found this cut size
```

`parseGraph(text)` reads the upstream adjacency-list format. `graphFromEdges(vertexCount, edges)` constructs the same
immutable graph shape from 0-based pairs. Both retain parallel edges as separate typed-array entries; both reject
self-loops and out-of-range labels. Solvers additionally reject graphs with fewer than two vertices or more than one
connected component.

### Terminal demo

Use the trial counts to choose between classic and recursive contraction at scale.

```sh
bun run demo:problem:min-cut
```

![Left: at 0.1% failure the classic Karger trial bound grows as n squared, reaching 903,642 trials at 512 vertices, while the Karger–Stein bound grows as log n, reaching 77. Right: on the vendored fixtures from 25 to 200 vertices, multiplying those trial counts by the measured median time per trial puts classic Karger 53 to 123 times faster than Karger–Stein at every size, with no crossover.](./figures/trial-bounds.png)

The left panel uses the documented success-probability bounds for a target failure probability of 0.1%. Those bounds
count independent trials, and a trial costs different amounts for the two solvers, so the right panel multiplies each
count by the median time per trial that [`results.json`](./__tests__/bench/results.json) records for that fixture size,
with the fastest and slowest round shaded. The textbook costs, O(n²) per contraction and O(n² log n) per recursive run,
favour Karger–Stein as `n` grows. The measured costs do not: fitted on log scales, one classic trial grows as n^1.2 here
and one recursive run as n^3.1. Across 25 to 200 vertices, reaching 0.1% failure takes 53–123× longer with Karger–Stein,
and the gap does not narrow with size. The demo also solves a four-cycle with seed 42.
[Trial estimators](./src/trials.ts)

## Algorithms and budgets

| Solver       | One top-level trial                                                              | Success lower bound used by its estimator |
| ------------ | -------------------------------------------------------------------------------- | ----------------------------------------- |
| Karger       | Contract uniformly sampled surviving edges until two components remain           | `2 / (n(n - 1))`                          |
| Karger–Stein | Branch twice at `ceil(1 + n / sqrt(2))`; enumerate all cuts at six supervertices | `1 / (2Hₙ - 2)`                           |

The contraction walks a static edge list. A sampled edge already internal to one component is rejected; every surviving
parallel edge therefore retains an equal chance of selection. Materialized recursive graphs keep the original vertices
belonging to each supervertex, which is how a final cut becomes a partition rather than only a number.

`estimateKargerTrials(n, targetFailureProbability)` and `estimateKargerSteinTrials(n, targetFailureProbability)` turn
those single-run lower bounds into an independent-trial count. They do not run a solver and neither solver calls them
implicitly. This separation keeps cost visible at every call site.

The recursive threshold and structure follow Karger and Stein's
[original paper](https://www.columbia.edu/~cs2035/courses/ieor6614.S09/Contraction.pdf). The Karger–Stein estimator uses
the later [`1 / (2Hₙ - 2)` analysis](https://arxiv.org/abs/2010.15770), rather than the unrelated helper formula in the
2020 source repository.

## Injected layouts

Both solvers default to `indexedDisjointSetFactory`. Pass `objectDisjointSetFactory`,
`structOfArraysDisjointSetFactory`, or an entry from `DISJOINT_SET_PRESETS` to compare the same contraction sequence
over another storage layout.

```ts
import { DISJOINT_SET_PRESETS, TrialCount, karger } from './src'

const result = karger(graph, {
  trials: TrialCount.make(100),
  random: splitmix32(42),
  disjointSet: DISJOINT_SET_PRESETS['struct-of-arrays'],
})
```

## Correctness

Run the suites independently:

```bash
bun --bun run --filter @knotkit/problem-min-cut test:unit
bun --bun run --filter @knotkit/problem-min-cut test:integration
bun --bun run --filter @knotkit/problem-min-cut bench
```

The unit suite checks parsing, error codes, deterministic replay, partition validity, metadata, immutability, trial
estimation, and every injected layout. Generated connected multigraphs are compared with an independent brute-force
partition oracle.

The integration suite pins all 40 input/output pairs, representative SHA-256 hashes and graph shapes, then checks every
recorded cut with one Karger–Stein trial using seed `fixture.index`. The budget is deliberately fixed rather than
timeout-driven. The exact base case counts edge multiplicities once and materializes partitions only for minimum cuts.

## Benchmarks

Every number in this section and in the right panel above comes from
[`__tests__/bench/results.json`](./__tests__/bench/results.json), which `bench:record` writes, and a unit test fails
when a table or a ratio here disagrees with that file. These timings predate the change to count parallel edges once per
exact base case. The recorded run used an Apple M1 Pro, macOS 14.4.1, bun 1.4.4. Classic Karger is timed per trial over
calls of 20 trials, ten calls per round for seven rounds. Karger–Stein is timed one run per round for five rounds. Every
call gets its own seed. A median is the median of the per-round medians; the range is the fastest and slowest round.
Lower is better. Run the following command on the target hardware to measure the current solver.

```bash
bun --bun run --filter @knotkit/problem-min-cut bench:record
```

`bench` runs the per-run and layout comparisons on `input_random_20_75.txt` under `vitest bench` for interactive use.

The Karger and Karger–Stein rows measure **one run each, not equal-confidence solutions**. Their success probabilities
differ, so the timing ratio is a cost comparison between algorithmic units. The right panel of the figure above is the
equal-confidence comparison.

### Per-run algorithm cost

On `input_random_20_75.txt` (`n = 75`, `m = 1,303`), over the default `indexed` layout:

| Algorithm unit                  | Median (ms) | Round range (ms) |
| ------------------------------- | ----------: | ---------------: |
| Classic Karger, one trial       |      0.0251 |    0.0225–0.0323 |
| Karger–Stein, one recursive run |         644 |          635–672 |

One recursive run costs 25,643 times as much as one classic trial here. Classic Karger's single-trial success lower
bound at `n = 75` is much smaller, so callers need different trial counts to target the same failure probability.

### Classic contraction by disjoint-set layout

Same graph, one classic trial. The `indexed` row is the same measurement as the classic row above.

| Layout             | Median (ms) | Round range (ms) |
| ------------------ | ----------: | ---------------: |
| `indexed`          |  **0.0251** |    0.0225–0.0323 |
| `object`           |      0.0393 |    0.0285–0.0525 |
| `struct-of-arrays` |      0.0334 |     0.029–0.0369 |

On this graph, the dense indexed layout is 1.33× faster than `struct-of-arrays` and 1.57× faster than `object`. Vertices
already are dense integers, so `indexed` avoids the generic layouts' element registry and map lookup. This is one
machine and one graph shape; it is evidence about this workload, not a universal layout ranking.

## Layout

```text
fixtures/    40 upstream graphs, 40 expected cuts, and the upstream license
src/         graph/parser, injected layouts, solvers, estimators, and errors
__tests__/
  unit/      examples and fast-check properties
  dataset/   provenance guards and the 40-graph conformance sweep
  bench/     bounded per-run and disjoint-set layout benchmarks
```

## License

[MIT](../../LICENSE). The vendored fixtures retain their [upstream MIT notice](./fixtures/LICENSE.algorithms-hw3).

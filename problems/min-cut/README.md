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

![Left: at 0.1% failure the classic Karger trial bound grows as n squared, reaching 903,642 trials at 512 vertices, while the Karger–Stein bound grows as log n, reaching 77. Right: weighting each trial by its modeled cost, n squared or n squared log n, narrows the gap at 512 vertices from 11,736 times to 1,304 times.](./figures/trial-bounds.png)

The curves use the documented success-probability bounds for a target failure probability of 0.1%. They predict
independent trials, whose cost is different for the two solvers, so the right panel weights each trial by its textbook
cost: O(n²) for one contraction and O(n² log n) for one recursive run. The demo also solves a four-cycle with seed 42.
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
timeout-driven. On the benchmark machine, the complete seeded sweep takes about 92 seconds.

## Benchmarks

The benchmark parses `input_random_20_75.txt` once before timing. Every body receives the same graph, seed `20`, and
one-trial budget. Counts are fixed at five measured iterations plus one warmup for the algorithm comparison, and 50 plus
five for the classic layout comparison.

The Karger and Karger–Stein rows measure **one run each, not equal-confidence solutions**. Their success probabilities
differ, so the timing ratio is a cost comparison between algorithmic units rather than a recommendation about how long
each solver should run for a target failure probability.

These figures are historical. Re-run `bun --bun run --filter @knotkit/problem-min-cut bench` on the target hardware
before using them for a runtime decision. Times are arithmetic means in milliseconds; lower is better.

### Per-run algorithm cost

| Algorithm unit                       | Mean (ms) |
| ------------------------------------ | --------: |
| Classic Karger, one full contraction |      0.22 |
| Karger–Stein, one recursive run      |    343.94 |

The recursive run costs about 1,567 times as much here. That ratio is intentionally **not** an equal-confidence
comparison: classic Karger's single-run success lower bound at `n = 75` is much smaller, and callers must use different
trial counts to target the same failure probability.

### Classic contraction by disjoint-set layout

| Layout             | Mean (ms) |
| ------------------ | --------: |
| `indexed`          | **0.078** |
| `object`           |     0.160 |
| `struct-of-arrays` |     0.145 |

On this graph, the dense indexed layout is about 1.9 times faster than `struct-of-arrays` and 2.1 times faster than
`object`. Vertices already are dense integers, so `indexed` avoids the generic layouts' element registry and map lookup.
This is one machine, seed, graph shape, and bounded run; it is evidence about this workload, not a universal layout
ranking.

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

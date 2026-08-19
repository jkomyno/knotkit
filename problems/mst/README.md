# 🌲 `@knotkit-problems/mst`

Minimum spanning tree, solved seven ways over the same vendored graphs, so the knotkit data structures can be compared inside a real workload instead of a micro-benchmark.

The problem comes from [`jkomyno/algorithms-hw1`](https://github.com/jkomyno/algorithms-hw1), the C++ repository this package ports. Its `test/` directory supplies the 68 vendored graphs and their exact expected weights.

This package is **private and never published**. It consumes `@knotkit/heap` and `@knotkit/disjoint-set` through their public entrypoints, and nothing consumes it. It has no build step and no export map, because it exists to be run.

## Why

`@knotkit/heap` and `@knotkit/disjoint-set` each ship their own micro-benchmarks, and those measure `pop` and `unite` in isolation. They do not answer the question a caller actually has, which is which layout wins inside an algorithm whose access pattern interleaves those operations against a graph's structure.

MST is a good workload for that. Prim's inner loop is `popEntry` and `updateKey` against an indexed priority queue, and Kruskal's is `unite` against a disjoint set. Each family has exactly one axis of variation and the graphs are fixed, so what moves between rows is the data structure and nothing else.

## Variants

| Family          | Injected structure     | Variants                        |
| --------------- | ---------------------- | ------------------------------- |
| Prim (eager)    | `PriorityQueueFactory` | `binary`, `k=2`, `k=4`, `k=8`   |
| Kruskal         | `DisjointSetFactory`   | `indexed`, `object`, `soa`      |
| Kruskal (naive) | none                   | one, as an algorithmic baseline |

## Usage

```ts
import { DISJOINT_SET_PRESETS, PRIORITY_QUEUE_PRESETS, kruskal, parseGraph, prim } from '@knotkit-problems/mst'

const graph = parseGraph(await readFile('fixtures/input_random_1_10.txt', 'utf8'))

prim(graph, { priorityQueue: PRIORITY_QUEUE_PRESETS['k=4'] }).weight // -7430
kruskal(graph, { disjointSet: DISJOINT_SET_PRESETS.soa }).weight // -7430
```

`prim` and `kruskal` never name a concrete structure. Each takes one constructor-shaped parameter, and `src/injectables.ts` is the only module that imports `@knotkit/heap` or `@knotkit/disjoint-set`. Adding a layout there enrolls it in the unit tests, the conformance sweep, and the benchmark at once, because all three iterate the same two preset tables. The factory types are monomorphic on purpose, since MST fixes both type parameters to `number`. That keeps declaration emit trivial under `isolatedDeclarations` and the presets one line each.

Prim is **eager** (decrease-key), not lazy (push-duplicates). Knotkit's priority queues reject duplicate values outright, so a lazy formulation would need a parallel staleness filter. It would also stop calling `updateKey`, the one operation that distinguishes an indexed priority queue from a plain heap and therefore the one most worth measuring.

Run the suites:

```bash
pnpm --filter @knotkit-problems/mst test:unit         # fast: examples and properties
pnpm --filter @knotkit-problems/mst test:integration  # the 68-graph sweep, ~25s
pnpm --filter @knotkit-problems/mst bench
```

## Correctness

Three independent oracles, so a defect has to fool all of them at once.

1. **The vendored ground truth.** All 68 graphs, each paired with its exact recorded MST weight. Every graph runs under every variant.
2. **The naive reference.** `kruskalNaive` shares no machinery with the injected solvers, no disjoint set and no priority queue, just a DFS over accepted edges. A bug inside either knotkit package cannot push it wrong in the same direction.
3. **Property tests.** Generated connected graphs, checked for cross-variant weight agreement, spanning-tree structure, no fabricated edges, the cut and cycle properties, and identical `DISCONNECTED_GRAPH` failure across all seven variants.

The naive reference runs in the conformance sweep only up to 2 000 vertices. Above that its `O(m · n)` cost is impractical, and the suite names the graphs it skipped rather than dropping them quietly.

### Fixture provenance

The 68 inputs and 68 expected weights are vendored verbatim from the **`test/`** directory of `jkomyno/algorithms-hw1`, fetched from the `master` branch on 2026-08-19. That is 23 890 338 bytes of inputs and 604 bytes of expected weights, byte-identical to upstream. Upstream is MIT licensed, as is this repository.

Anyone refreshing these fixtures must pull from upstream `test/`, **not** from `datasets/`. Both directories hold 68 similarly named graphs across the same size ladder, but they are different graph sets. `test/` pairs every input with an expected weight in one consistent index format. `datasets/` ships no expected weights at all, and its `input_random_01_10.txt` is a different graph entirely, a 9-edge path with MST `29316` where the vendored `input_random_1_10.txt` has 10 edges including the self-loop `2 2 2795` and MST `-7430`. Re-vendoring both halves from `datasets/` would produce a suite that is internally consistent and silently checking the wrong graphs. `__tests__/dataset/conformance.test.ts` carries a provenance guard pinned to `input_random_1_10.txt` that fires on exactly that mistake.

An input file `input_random_<index>_<vertexCount>.txt` holds an `n m` header followed by `m` lines of `u v w`, one undirected edge between 1-based vertices `u` and `v` with a signed integer weight `w`. Self-loops (`u === v`) and parallel edges both occur in the data, and the expected weights were computed with them present, so the parser preserves both. Each `output_random_<index>_<vertexCount>.txt` file holds a single signed integer, the exact total weight of a minimum spanning tree of the paired input.

## Results

One representative graph at each of four sizes, out of the seventeen in the dataset. Times are the mean of a `vitest bench` run. Lower is better.

**Machine:** Apple M1 Pro, macOS 14.4.1 (arm64), Node.js v24.13.0. Measured 2026-08-19.

### Prim, by priority-queue layout (ms)

|       n |       m | `binary` |  `k=2` |  `k=4` |      `k=8` |
| ------: | ------: | -------: | -----: | -----: | ---------: |
|   1 000 |   1 333 |     0.96 |   1.72 |   0.90 |   **0.82** |
|  10 000 |  13 259 |    11.85 |  13.60 |  11.41 |  **10.37** |
|  40 000 |  53 376 |    73.94 |  79.66 |  63.10 |  **59.41** |
| 100 000 | 133 127 |   254.79 | 288.80 | 227.95 | **208.90** |

### Kruskal, by disjoint-set layout (ms)

|       n |       m | `indexed` | `object` | `soa` |
| ------: | ------: | --------: | -------: | ----: |
|   1 000 |   1 333 |  **0.23** |     0.39 |  0.43 |
|  10 000 |  13 259 |  **3.00** |     5.01 |  4.53 |
|  40 000 |  53 376 | **13.64** |    25.71 | 21.82 |
| 100 000 | 133 127 | **36.71** |    78.61 | 58.83 |

### Naive Kruskal baseline

|     n |     m | `naive` |
| ----: | ----: | ------: |
| 1 000 | 1 333 |  302.09 |

At a thousand vertices the naive baseline is already about 1 300× slower than Kruskal over the indexed layout, which is why it is reported at one size only.

### What the numbers say

**Within Prim, higher arity wins, and `k=2` is not the binary layout.** The ordering `k=8 < k=4 < binary < k=2` holds at every size and across repeated runs. The k-ary layout at arity 2 is consistently the slowest, because it pays k-ary indexing arithmetic for a tree of exactly binary shape, which is what the dedicated binary layout avoids. Above that, flattening the tree helps. MST does far more `updateKey` calls than pops, and decrease-key only ever sifts up, so it benefits from shallower depth without paying the wider sift-down comparisons that a pop-heavy workload would.

**Within Kruskal, the dense typed-array layout wins decisively, and its margin grows.** `indexed` is 1.7× ahead of the next layout at a thousand vertices and 1.6–2.1× ahead at a hundred thousand. It is the only layout that skips the element-to-index `Map` entirely, and MST's vertices are exactly the dense integer range it is built for. Between the two generic layouts, `soa` overtakes `object` from ten thousand vertices upward, as the typed-array storage starts paying off once the node objects stop fitting comfortably in cache. At a thousand vertices `object` is marginally ahead.

### What the numbers do not say

**Kruskal's reported time includes tree orientation.** Kruskal learns the tree's shape but not its orientation, so it ends with one `O(n)` breadth-first pass that roots the accepted edges. Measured separately, that pass is 6.7–7.6% of Kruskal's total at every size on the ladder. It stays inside the timed region on purpose, because Prim produces a rooted tree as it goes and moving the pass out would make the two families measure different deliverables. It is also identical work across all three disjoint-set layouts, so it compresses the ratios between them slightly and cannot reorder them.

**Do not read the two tables against each other.** Kruskal looks several times faster than Prim here, and that comparison is close to meaningless. Kruskal's cost on these graphs is dominated by sorting ~130 000 integers, which no injected layout varies, while Prim's is dominated by queue operations, which is the thing being varied. The families are set up to measure within themselves. Across them, this is a fact about these sparse graphs (`m ≈ 1.33n`) and a fast sort, not a verdict on the algorithms.

**This is one machine, one run, one dataset shape.** A `vitest bench` sweep is a directional signal about constant factors, not a claim about asymptotic behavior. The graphs are sparse and randomly generated, so a dense or adversarial graph could reorder these rows.

## Deviation from the C++ lineage

The upstream repository compared `KruskalUnionFind` (union by size) against `KruskalUnionFindCompressed` (union by rank plus path compression). That axis has no counterpart here, because all three `@knotkit/disjoint-set` kinds are union by rank with path halving and differ only in storage layout.

So the port swaps the axis. It benchmarks layout instead of union strategy, and keeps naive Kruskal as the separate algorithmic baseline. Benchmarking the axis the library actually exposes is the useful measurement, and reimplementing union-by-size inside this package would benchmark code that nobody ships. The old repository's archived benchmark CSVs are therefore related lineage rather than a comparable baseline, with a different language, different hardware, and a different variant set.

## Layout

```text
fixtures/    68 vendored graphs and their 68 expected weights
src/
  graph.ts        Graph type, CSR + edge-list construction
  injection.ts    the two factory contracts, importing nothing concrete
  injectables.ts  the only module naming concrete knotkit structures
  prim.ts kruskal.ts kruskal-naive.ts
__tests__/
  unit/       examples and fast-check properties
  dataset/    the 68-graph conformance sweep
  bench/      the size-ladder benchmark
```

## License

[MIT](../../LICENSE), like the upstream fixture source [`jkomyno/algorithms-hw1`](https://github.com/jkomyno/algorithms-hw1).

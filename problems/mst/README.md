# `@knotkit/problem-mst`

Minimum spanning tree, solved seven ways over the same vendored graphs, so the knotkit data structures can be compared
inside a real workload instead of a micro-benchmark.

This package is **private and never published**. It consumes `knotkit/heap` and `knotkit/disjoint-set` through their
public entrypoints, and nothing consumes it. It has no build step and no export map, because it exists to be run.

## Origin

The problem is a port of [`jkomyno/algorithms-hw1`](https://github.com/jkomyno/algorithms-hw1), a C++ assignment the
author wrote as a university student. Its `test/` directory supplies the 68 vendored graphs and their exact expected
weights.

`knotkit/heap` and `knotkit/disjoint-set` each ship their own micro-benchmarks, and those measure `pop` and `unite` in
isolation. They do not answer the question a caller actually has, which is which layout wins inside an algorithm whose
access pattern interleaves those operations against a graph's structure.

Prim's inner loop is `popEntry` and `updateKey` against an indexed priority queue, and Kruskal's is `unite` against a
disjoint set. Each family has exactly one axis of variation and the graphs are fixed, so what moves between rows is the
data structure and nothing else.

## Usage

```ts
import { readFile } from 'node:fs/promises'
import { DISJOINT_SET_PRESETS, PRIORITY_QUEUE_PRESETS, kruskal, parseGraph, prim } from './src'

const graph = parseGraph(await readFile('fixtures/input_random_1_10.txt', 'utf8'))

prim(graph, { priorityQueue: PRIORITY_QUEUE_PRESETS['k=4'] }).weight // -7430
kruskal(graph, { disjointSet: DISJOINT_SET_PRESETS['struct-of-arrays'] }).weight // -7430
```

`prim` and `kruskal` never name a concrete structure. Each takes one constructor-shaped parameter, and
`src/injectables.ts` is the only module that imports `knotkit/heap` or `knotkit/disjoint-set`. Adding a layout there
enrolls it in the unit tests, the conformance sweep, and the benchmark at once, because all three iterate the same two
preset tables. The factory types are monomorphic on purpose, since MST fixes both type parameters to `number`. That
keeps declaration emit trivial under `isolatedDeclarations` and the presets one line each.

Prim is **eager** (decrease-key), not lazy (push-duplicates). Knotkit's priority queues reject duplicate values
outright, so a lazy formulation would need a parallel staleness filter. It would also stop calling `updateKey`, the one
operation that distinguishes an indexed priority queue from a plain heap and therefore the one most worth measuring.

Run the suites:

```bash
bun --bun run --filter @knotkit/problem-mst test:unit         # fast: examples and properties
bun --bun run --filter @knotkit/problem-mst test:integration  # the 68-graph sweep, ~25s
bun --bun run --filter @knotkit/problem-mst bench
```

### Terminal demo

See how many sorted edges Kruskal tests for cycles before it has enough edges to connect the graph.

```sh
bun run demo:problem:mst
```

![Share of each fixture's input edges that Kruskal keeps in the tree, rejects because they would close a cycle, or never examines. At 1,000 vertices it keeps 75%, rejects 24%, and skips 1%; the 20-vertex fixture leaves 7 of 27 edges unexamined.](./figures/kruskal-edge-work.png)

The plot counts calls to the indexed disjoint set on eight [vendored graphs](./fixtures) and splits each graph's edges
by what Kruskal did with them. Kruskal stops once it accepts enough edges for the tree, but these graphs carry only
about 1.3 edges per vertex, so early stopping skips few of them. The demo also runs eager Prim on the same inputs. Both
return weight −7,430 on the ten-vertex example.

## Injected layouts

| Family          | Injected structure     | Variants                                |
| --------------- | ---------------------- | --------------------------------------- |
| Prim (eager)    | `PriorityQueueFactory` | `binary`, `k=2`, `k=4`, `k=8`           |
| Kruskal         | `DisjointSetFactory`   | `indexed`, `object`, `struct-of-arrays` |
| Kruskal (naive) | none                   | one, as an algorithmic baseline         |

## Correctness

Three independent oracles:

1. **The vendored ground truth.** All 68 graphs with their exact recorded MST weights, from `jkomyno/algorithms-hw1`'s
   `test/` directory. Every graph runs under every variant, and a provenance guard pins `input_random_1_10.txt` (10
   edges, MST `-7430`) because upstream `datasets/` holds different graphs under the same names.
2. **The naive reference.** `kruskalNaive` shares no machinery with the injected solvers, no disjoint set and no
   priority queue, just a DFS over accepted edges. A bug inside either knotkit package cannot push it wrong in the same
   direction.
3. **Property tests.** Generated connected graphs, checked for cross-variant weight agreement, spanning-tree structure,
   no fabricated edges, the cut and cycle properties, and identical `DISCONNECTED_GRAPH` failure across all seven
   variants.

The naive reference runs in the conformance sweep only up to 2 000 vertices. Above that its `O(m · n)` cost is
impractical, and the suite names the graphs it skipped rather than dropping them quietly.

## Benchmarks

These figures are historical. Re-run `bun --bun run --filter @knotkit/problem-mst bench` on the target hardware before
using them for a runtime decision. One representative graph at each of four sizes, out of the seventeen in the dataset.
Times are the mean of a `vitest bench` run in milliseconds; lower is better.

### Prim, by priority-queue layout (ms)

|       n |       m | `binary` |  `k=2` |  `k=4` |      `k=8` |
| ------: | ------: | -------: | -----: | -----: | ---------: |
|   1 000 |   1 333 |     0.78 |   0.81 |   0.77 |   **0.68** |
|  10 000 |  13 259 |    11.86 |  12.97 |   9.96 |  **10.16** |
|  40 000 |  53 376 |    61.31 |  71.24 |  56.56 |  **51.19** |
| 100 000 | 133 127 |   199.47 | 216.37 | 167.10 | **158.04** |

### Kruskal, by disjoint-set layout (ms)

|       n |       m | `indexed` | `object` | `struct-of-arrays` |
| ------: | ------: | --------: | -------: | -----------------: |
|   1 000 |   1 333 |  **0.16** |     0.24 |               0.34 |
|  10 000 |  13 259 |  **2.17** |     4.12 |               3.28 |
|  40 000 |  53 376 |  **9.55** |    16.76 |              14.64 |
| 100 000 | 133 127 | **26.04** |    52.22 |              40.39 |

### Naive Kruskal baseline

|     n |     m | `naive` |
| ----: | ----: | ------: |
| 1 000 | 1 333 |  158.21 |

At a thousand vertices the naive baseline is already about 1,000× slower than Kruskal over the indexed layout, which is
why it is reported at one size only.

### What the numbers say

**Within Prim, higher arity wins, and `k=2` is not the binary layout.** The ordering `k=8 < k=4 < binary < k=2` holds at
every size and across repeated runs. The k-ary layout at arity 2 is consistently the slowest, because it pays k-ary
indexing arithmetic for a tree of exactly binary shape, which is what the dedicated binary layout avoids. Above that,
flattening the tree helps. MST does far more `updateKey` calls than pops, and decrease-key only ever sifts up, so it
benefits from shallower depth without paying the wider sift-down comparisons that a pop-heavy workload would.

**Within Kruskal, the dense typed-array layout wins decisively, and its margin grows.** `indexed` is about 1.5× ahead at
smaller graphs and up to about 2.1× ahead at a hundred thousand. It is the only layout that skips the element-to-index
`Map` entirely, and MST's vertices are exactly the dense integer range it is built for. Between the two generic layouts,
`struct-of-arrays` overtakes `object` from ten thousand vertices upward, as the typed-array storage starts paying off
once the node objects stop fitting comfortably in cache. At a thousand vertices `struct-of-arrays` is still slower than
`object`, but the gap is now narrow.

### What the numbers do not say

**Kruskal's reported time includes tree orientation.** Kruskal learns the tree's shape but not its orientation, so it
ends with one `O(n)` breadth-first pass that roots the accepted edges. Measured separately, that pass is 6.7–7.6% of
Kruskal's total at every size on the ladder. It stays inside the timed region on purpose, because Prim produces a rooted
tree as it goes and moving the pass out would make the two families measure different deliverables. It is also identical
work across all three disjoint-set layouts, so it compresses the ratios between them slightly and cannot reorder them.

**Do not read the two tables against each other.** Kruskal looks several times faster than Prim here, and that
comparison is close to meaningless. Kruskal's cost on these graphs is dominated by sorting ~130 000 integers, which no
injected layout varies, while Prim's is dominated by queue operations, which is the thing being varied. The families are
set up to measure within themselves. Across them, this is a fact about these sparse graphs (`m ≈ 1.33n`) and a fast
sort, not a verdict on the algorithms.

**This is one machine, one run, one dataset shape.** A `vitest bench` sweep is a directional signal about constant
factors, not a claim about asymptotic behavior. The graphs are sparse and randomly generated, so a dense or adversarial
graph could reorder these rows.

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

[MIT](../../LICENSE), like the upstream fixture source
[`jkomyno/algorithms-hw1`](https://github.com/jkomyno/algorithms-hw1).

# `@knotkit/problem-mst`

Minimum spanning tree, solved by Prim and Kruskal over every injected knotkit layout, by Borůvka, and by the
deterministic linear-comparison algorithm of Khanna, Putterman and Song (2026), over the same vendored graphs. The data
structures are compared inside a real workload instead of a micro-benchmark, and the new algorithm is measured against
the classics in the unit its proof counts: weight comparisons per edge.

This package is **private and never published**. It consumes `knotkit/heap`, `knotkit/disjoint-set`, and `knotkit/prng`
through their public entrypoints, and nothing consumes it. It has no build step and no export map, because it exists to
be run.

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
import { splitmix32 } from 'knotkit/prng'
import { DISJOINT_SET_PRESETS, PRIORITY_QUEUE_PRESETS, boruvka, certificateMst, kruskal, parseGraph, prim } from './src'

const graph = parseGraph(await readFile('fixtures/input_random_1_10.txt', 'utf8'))

prim(graph, { priorityQueue: PRIORITY_QUEUE_PRESETS['k=4'] }).weight // -7430
kruskal(graph, { disjointSet: DISJOINT_SET_PRESETS['struct-of-arrays'] }).weight // -7430
boruvka(graph).weight // -7430
certificateMst(graph, { random: splitmix32(1), onStats: ({ comparisons }) => console.log(comparisons) }).weight // -7430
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

![Mean weight comparisons per edge over five seeded random graphs with 16 edges per vertex, from 8,000 to 256,000 edges, with the range across seeds shaded. The certificate algorithm rises from 8.5 to 9.3; Kruskal's sort climbs from 11.6 to 16.6; Borůvka climbs from 6.8 to 10.3 and averages more comparisons than the certificate algorithm from 128,000 edges.](./figures/comparisons-per-edge.png)

The first plot counts weight comparisons on graphs drawn by `randomGraph`, five seeds at each of six sizes; fewer is
better, since a comparison is the unit the linear bound counts. Each doubling of the edge count adds 0.16 comparisons
per edge to the certificate algorithm's mean, against 0.70 for Borůvka and 1.00 for Kruskal's sort. Six sizes cannot
show a constant, but the certificate line grows the slowest of the three. From 128,000 edges on, it averages the fewest
comparisons; the seed ranges of the certificate algorithm and Borůvka still overlap at 3 of the 6 sizes.

![Share of each fixture's input edges that Kruskal keeps in the tree, rejects because they would close a cycle, or never examines. At 1,000 vertices it keeps 75%, rejects 24%, and skips 1%; the 20-vertex fixture leaves 7 of 27 edges unexamined.](./figures/kruskal-edge-work.png)

The plot counts calls to the indexed disjoint set on eight [vendored graphs](./fixtures) and splits each graph's edges
by what Kruskal did with them. Kruskal stops once it accepts enough edges for the tree, but these graphs carry only
about 1.3 edges per vertex, so early stopping skips few of them. The demo also runs eager Prim on the same inputs. Both
return weight −7,430 on the ten-vertex example.

## The linear-time algorithm

Khanna, Putterman and Song,
["A Deterministic Linear Time Algorithm for Minimum Spanning Tree"](https://github.com/Louiealbp/DLMST/blob/main/final.pdf)
(November 2026), prove that a minimum spanning tree needs only `O(m)` weight comparisons. Pettie and Ramachandran
(JACM 2002) had already given an algorithm whose running time matches the comparison complexity, so the bound gives a
deterministic `O(m)` running time. `certificateMst` is the comparison algorithm itself, the paper's Algorithm 2:

1. Run Borůvka phases, keeping the edges they contract, until the contracted graph is dense enough (below).
2. Build a certificate forest `F` on the contracted graph (Algorithm 1). Edges are scheduled into `t²` rounds. An edge
   whose endpoints both have spokes to different portals, and which `F` does not already join below its spokes' weight,
   is projected onto those portals and handed to a child call. Every other edge waits for the end of its block, where
   each vertex declares its `r²` lightest admissible neighbours, new portals cover every full neighbourhood, and spokes
   move to the lightest new portal.
3. Drop every edge `F` supports, meaning `F` joins its endpoints through lighter edges, and recurse on what is left.

Each edge the recursion drops is the heaviest on some cycle, and every forest edge comes out of an exact recursive call,
so the result is a minimum spanning tree for any choice of constants and any schedule. A property test holds that over
random graphs, constants, and seeds. The constants move only the cost. `CertificateStats.shrink` reports the quantity
the proof rests on, `(|F| + |U(F)| + Σ|Eᵢ|) / m` at each outer level, which Theorem 4.1 needs at or below 1/2; on the
dense benchmark graphs it is 0.31–0.32, and a unit test holds it under 1/2.

Three substitutions separate this from the paper's construction. None of them changes the output.

- **The schedule.** Lemma 3.11 proves a schedule exists that puts few edges in bad rounds for every possible history,
  and finds it by enumerating schedules. `certificateMst` draws one uniformly at random from `options.random`, which is
  the distribution the lemma's averaging argument starts from.
- **Preferred actions.** Section 3.5 estimates each edge's preferred action from a sample it also finds by enumeration.
  `certificateMst` computes every preferred action exactly with one batch of path-maximum queries per round.
- **The constants.** The paper sets `t = γ·d³` and `r = 8t³` at depth `d`, with `γ ≥ 128`. That is 16,384 rounds in the
  first call and a quota of `r² ≈ 2.8·10¹⁶` edges per vertex, so on any real graph every vertex declares everything and
  the certificate does no work. `CERTIFICATE_PARAMETERS` keeps both formulas and scales them down: `t = ⌈2d³⌉` and
  `r = max(2, ⌊t³/4⌉)`, so `t = 2, 16, 54` and `r = 2, 1024, …`. The paper's phase count `k` is "large enough" that
  `C·√(m·n′) ≤ 3m/8`, a condition on the contracted density; `density: 32` runs phases until `m/n′ ≥ 32`, which
  collapses to plain Borůvka on sparse graphs and starts the certificate early on dense ones.

Path-maximum queries use King's simplification of Komlós (Algorithmica 1997), as Lemma 2.9 asks. A naive tree climb here
made comparisons per edge grow with `n` again. Below depth 1, vertex selection is Lemma 3.3's halving over
median-of-medians, which saves admissibility tests. At depth 1 no edge has been projected, so a test costs nothing;
there a single scan keeps the `r²` lightest groups in `O(deg · log r²)` comparisons. That one change took the dense
graph from 34.5 comparisons per edge to 9.3.

**What it costs.** The vendored fixtures are too sparse to separate the algorithms: random graphs at `m ≈ 1.33n` shed
most edges in each Borůvka phase, so Borůvka is already close to linear on them, and the density rule leaves the
certificate little to do (4.6 comparisons per edge at 100,000 vertices against Borůvka's 4.3). On `randomGraph` at 16
edges per vertex, the certificate algorithm's mean grows by 0.16 comparisons per edge for each doubling, reaching 9.3 at
256,000 edges, while sorting and Borůvka grow faster, and it averages the fewest comparisons from 128,000 edges on.
Fewer comparisons do not yet mean less time: each comparison carries more bookkeeping, so it takes 1.21–1.53× Borůvka's
time and 1.07–2.45× Kruskal's in the [benchmarks](#benchmarks).

## Injected layouts

| Family          | Injected structure     | Variants                                |
| --------------- | ---------------------- | --------------------------------------- |
| Prim (eager)    | `PriorityQueueFactory` | `binary`, `k=2`, `k=4`, `k=8`           |
| Kruskal         | `DisjointSetFactory`   | `indexed`, `object`, `struct-of-arrays` |
| Kruskal (naive) | none                   | one, as an algorithmic baseline         |
| Borůvka         | none                   | one                                     |
| Certificate     | none                   | one, with tunable constants             |

## Correctness

Three independent oracles:

1. **The vendored ground truth.** All 68 graphs with their exact recorded MST weights, from `jkomyno/algorithms-hw1`'s
   `test/` directory. Every graph runs under every variant, and a provenance guard pins `input_random_1_10.txt` (10
   edges, MST `-7430`) because upstream `datasets/` holds different graphs under the same names.
2. **The naive reference.** `kruskalNaive` shares no machinery with the injected solvers, no disjoint set and no
   priority queue, just a DFS over accepted edges. A bug inside either knotkit package cannot push it wrong in the same
   direction.
3. **Property tests.** Generated connected graphs, checked for cross-variant weight agreement, spanning-tree structure,
   no fabricated edges, the cut and cycle properties, and identical `DISCONNECTED_GRAPH` failure across every variant.
   `certificateMst` is also checked against the naive reference under randomly drawn constants, and its two
   comparison-counting subroutines, path maxima and lightest representatives, each against a brute-force model.

The naive reference runs in the conformance sweep only up to 2 000 vertices. Above that its `O(m · n)` cost is
impractical, and the suite names the graphs it skipped rather than dropping them quietly.

## Benchmarks

Every number in this section comes from [`__tests__/bench/results.json`](./__tests__/bench/results.json), which
`bench:record` writes, and a unit test fails when a table or a ratio below disagrees with that file. The recorded run
used an Apple M1 Pro, macOS 14.4.1, bun 1.4.4. Each row runs three warmups, then seven rounds with the rows of one graph
interleaved; a cell is the median of the seven per-round medians, in milliseconds, and the file keeps the fastest and
slowest round beside it. Lower is better. Re-record on the target hardware before using these for a runtime decision:

```bash
bun --bun run --filter @knotkit/problem-mst bench:record
```

`bench` runs the same workloads under `vitest bench` for interactive comparison, and also splits each layout's
construction from its use. The tables use one representative graph at each of four sizes, out of the seventeen in the
dataset.

### Prim, by priority-queue layout (ms)

|       n |       m | `binary` |  `k=2` |      `k=4` |  `k=8` |
| ------: | ------: | -------: | -----: | ---------: | -----: |
|   1 000 |   1 333 | **0.52** |   0.56 |       0.53 |   0.54 |
|  10 000 |  13 259 |     5.90 |   6.35 |   **5.50** |   5.74 |
|  40 000 |  53 376 |    31.50 |  34.42 |  **29.20** |  29.72 |
| 100 000 | 133 127 |   116.08 | 124.70 | **106.11** | 106.24 |

### Kruskal, by disjoint-set layout (ms)

|       n |       m | `indexed` | `object` | `struct-of-arrays` |
| ------: | ------: | --------: | -------: | -----------------: |
|   1 000 |   1 333 |  **0.18** |     0.25 |               0.24 |
|  10 000 |  13 259 |  **2.47** |     3.18 |               3.03 |
|  40 000 |  53 376 | **11.41** |    14.58 |              13.89 |
| 100 000 | 133 127 | **31.31** |    46.58 |              39.73 |

### Comparison-model algorithms (ms)

The four vendored sizes, then two `randomGraph` draws at 16 edges per vertex. The `kruskal / indexed` column is the same
measurement as the `indexed` column above.

|       n |       m | `kruskal / indexed` | `boruvka` | `certificate` |
| ------: | ------: | ------------------: | --------: | ------------: |
|   1 000 |   1 333 |            **0.18** |      0.29 |          0.38 |
|  10 000 |  13 259 |                2.47 |  **2.30** |          3.27 |
|  40 000 |  53 376 |               11.41 | **10.86** |         13.59 |
| 100 000 | 133 127 |               31.31 | **27.68** |         33.55 |
|   4 000 |  64 000 |           **12.06** |     19.74 |         29.57 |
|  16 000 | 256 000 |           **57.25** |     84.93 |        130.35 |

### Naive Kruskal baseline

|     n |     m | `naive` |
| ----: | ----: | ------: |
| 1 000 | 1 333 |  167.62 |

At a thousand vertices the naive baseline is already 918× slower than Kruskal over the indexed layout, which is why it
is reported at one size only.

### What the numbers say

**Within Prim, `k=2` is the slowest layout at 4 of 4 sizes, and `k=4` has the lowest median at 3 of 4 sizes.** From ten
thousand vertices up, `k=4` runs 1.07–1.09× faster than `binary`, and `k=8` takes 1.00–1.04× as long. At a thousand
vertices the four layouts are within 8% of each other and `binary` has the lowest median. The k-ary layout at arity 2
pays k-ary indexing arithmetic for a tree of exactly binary shape, which is what the dedicated binary layout avoids.
Above that, flattening the tree helps up to arity 4. MST does far more `updateKey` calls than pops, and decrease-key
only ever sifts up, so it benefits from shallower depth without paying the wider sift-down comparisons that a pop-heavy
workload would.

**Within Kruskal, the dense typed-array layout wins at every size.** `indexed` has the lowest median at 4 of 4 sizes,
1.22–1.30× ahead of the next layout and 1.49× ahead of `object` at a hundred thousand vertices. It is the only layout
that skips the element-to-index `Map` entirely, and MST's vertices are exactly the dense integer range it is built for.
Between the two generic layouts, `struct-of-arrays` is faster than `object` at 4 of 4 sizes.

**The linear-comparison algorithm is the slowest of the three at 6 of 6 graphs.** It spends 1.21–1.53× Borůvka's time
and 1.07–2.45× Kruskal's. On the dense graphs it makes fewer comparisons than Borůvka on average and still loses on
time: each certificate call makes up to `t² + t` exact recursive calls and rebuilds a Borůvka tree for every batch of
path-maximum queries, work the comparison count does not see. Borůvka beats Kruskal at 3 of 6 graphs, the three larger
sparse fixtures; on the dense graphs Kruskal leads, because a native integer sort is far cheaper per comparison than
either algorithm's bookkeeping.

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

**This is one machine, one recording, one dataset shape.** Seven interleaved rounds bound the noise within a run, not
across machines or runtimes. The tables are a directional signal about constant factors, not a claim about asymptotic
behavior. The graphs are sparse and randomly generated, so a dense or adversarial graph could reorder these rows.

## Layout

```text
fixtures/    68 vendored graphs and their 68 expected weights
src/
  graph.ts        Graph type, CSR + edge-list construction
  injection.ts    the two factory contracts, importing nothing concrete
  injectables.ts  the only module naming concrete knotkit structures
  prim.ts kruskal.ts kruskal-naive.ts boruvka.ts
  certificate-mst.ts  Khanna–Putterman–Song, with its constants and counters
  random-graph.ts     seeded connected multigraphs for the dense benchmark rows
  internal/
    certificate.ts      Algorithms 1 and 2
    forest-paths.ts     King–Komlós path maxima
    representatives.ts  Lemma 3.3 selection over median-of-medians
__tests__/
  unit/       examples and fast-check properties
  dataset/    the 68-graph conformance sweep
  bench/      the size-ladder benchmark
```

## License

[MIT](../../LICENSE), like the upstream fixture source
[`jkomyno/algorithms-hw1`](https://github.com/jkomyno/algorithms-hw1).

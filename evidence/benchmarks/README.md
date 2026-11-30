# Benchmark comparisons

These figures compare Knotkit structures with native JavaScript alternatives and npm libraries on fixed inputs. They
include workloads where native operations win, such as direct array reads. Each workload has its own time axis. The
figure labels logarithmic axes where timings span a wide range.

Ten of these module workloads also have Bun CPU flame graphs, native or library baselines, and matched timings for the
implementation changes tested. [CPU profile survey](./profiles/survey/README.md)

## Reproduce the figures

Install the workspace with `bun install --frozen-lockfile`. Use the Bun pin in [`.mise.toml`](../../.mise.toml), Python
3.11 or later, and `uv`. Run from the repository root.

```bash
mise exec -- bun run bench:figures
```

The command runs each selected benchmark file under `bun test`, one file at a time, five times over, then renders the
PNGs with Matplotlib. Pass `--output /tmp/knotkit-bench/results.json` to write the record somewhere else. Render the
recorded timings without running the benchmarks again.

```bash
uv run scripts/benchmarks/plot.py evidence/benchmarks/results.json
```

Each point is the median of five within-run p50s. Each line spans the smallest to largest of those five p50s. The
harness warms each task before its timed phase, and `--rerun-each` repeats the file's comparisons in a fresh process in
registration order. Times cover an entire workload invocation, including construction where the panel says build, fill,
or heapify. Read-only lookups use prebuilt structures. The [recorded timings](./results.json) contain the five p50s in
milliseconds for every row. These are local microbenchmarks. Results depend on the runtime, machine, and input
distribution.

The scalar sketch chart comes from `bun run evaluate`, whose capture stays local; `bun run evaluate:report` renders it
again. Render the [recorded samples](./sketch-results.json) with the same plotting script instead of re-measuring.

```bash
mise exec -- python3 -B scripts/benchmarks/sketches.py
uv run scripts/benchmarks/plot.py evidence/benchmarks/sketch-results.json
```

## Reading the baselines

A ratio against a baseline means different things depending on what the baseline does. Each section below states its
baseline. These cases are algorithmic-class comparisons, where Knotkit does less work by design, not the same algorithm
in faster code:

- **Indexed priority queue:** the heap-js adapter finds each item by value with a linear search, removes it, and pushes
  the replacement. Knotkit updates the key in place through its index.
- **Sorted merge:** the baseline materializes and sorts the full input before taking 32 IDs. Knotkit merges lazily and
  stops after the prefix.
- **Integer bitset:** ordered iteration over a `Set` includes copying and sorting. For intersection, the manual `Set`
  loop counts directly, while `Set.intersection().size` materializes the intersection first.
- **Inverted index:** the sorted-union baseline deduplicates through a `Set` and sorts.
- **Snapshot set:** each reference snapshot copies the current `Set` into a `Map`.
- **Disjoint set:** the `Map` of `Set`s baseline moves the smaller set into the larger one on merge.
- **Heap drain:** one panel also times sorting an array up front and reading it in order.

These cases compare against a reference implementation of the same operation, so a gap reflects layout and call
overhead. Native operations can win, as the direct array reads in the ordered map and frequency table panels do.

- **Deque, heap (heap-js), cache, graph traversal:** the same operation and policy, against `Array`, denque, heap-js,
  `Map`, lru-cache, or a typed-array graph.
- **Scalar sketches:** bloom-filters, compared only when both meet the same accuracy target.

For caller workloads, `bun run bench:overhead` audits each panel as `yes` or `no` for same algorithm. It records
Dijkstra, Prim, Kruskal, and the sliding-window-minimum deque as the same algorithm as their handwritten baselines. It
records the sliding-window-minimum comparison against rescanning on expiry and the frequency-table median as different
algorithms.

## Deque

`Array`, [denque 2.1.0](https://github.com/invertase/denque), and a pre-sized typed-array FIFO for the known-size
fill-and-drain workload. The sliding-window comparison consumes each evicted value.

![Deque latency for FIFO, sliding-window sum, both-end operations, and iteration](./deque.png)

## Heap

[heap-js 2.7.1](https://github.com/ignlg/heap-js) is the reference for heapify, repeated pushes, and draining. The drain
workload also shows the cost of sorting an array up front and reading it in order.

![Heapify, push, and heapify-and-drain timings against heap-js and array sorting](./heap.png)

## Indexed priority queue

The heap-js adapter locates each item by value and removes it with a linear search before pushing the replacement. The
chart times queue construction and all updates together.

![Indexed priority queue build, drain, and update timings against heap-js](./priority-queue.png)

## Least-recently-used cache

All rows use least-recently-used eviction and count the same hits on each trace. The baselines are an insertion-order
`Map` and [lru-cache 11.2.5](https://github.com/isaacs/node-lru-cache).

![Least-recently-used cache latency on skewed access and a sequential scan](./cache.png)

## Integer bitset

All rows probe 500 hits and 500 misses in the membership workload. Ascending iteration over a `Set` includes copying and
sorting. The intersection inputs are prebuilt. The manual `Set` loop counts directly, while `Set.intersection().size`
first materializes the intersection.

![Dense and Roaring bitset timings against Set for membership, ordered iteration, and intersection](./bitset.png)

## Disjoint set

The `Map` baseline stores a reference to the member `Set` for each element and moves the smaller set into the larger one
on merge. The indexed Knotkit layout accepts dense integer IDs.

![Disjoint set construction and scattered merge timings against a Map of Sets](./disjoint-set.png)

## Frequency table

The `Uint32Array` baseline scans for a prefix sum and indexes directly to read a single count. All prefix-sum rows start
with empty counts and reset them between invocations.

![Frequency table update and prefix sum timings alongside individual count lookups](./frequency-table.png)

## Graph traversal

Each breadth-first search produces distances, parents, and visit order. The handwritten baseline traverses a prebuilt
compressed sparse row graph using typed arrays. Both graph layouts retain parallel edges.

![Breadth-first search timings against a typed-array implementation that returns the same outputs](./graph.png)

## Inverted index

The `Map` baseline stores arrays of sorted record IDs. It uses a `Set` and sort to visit a deduplicated union in
ascending order.

![Packed inverted index timings against a Map of arrays for building, posting scans, and sorted unions](./inverted-index.png)

## Ordered map

The sorted array baseline uses direct indexing on fixed keys. The indexed skip list also supports updates between reads.

![Rank lookup latency in an indexed skip list and a pre-sorted array](./ordered-map.png)

## Snapshot set

The reference copies the current `Set` into a `Map` on each snapshot. The oldest-snapshot panel includes construction,
snapshot creation, mutations, and the final membership queries.

![Snapshot set timings against full Set copies across mutation and historical reads](./snapshot-set.png)

## Sorted merge

Both implementations consume the first 32 IDs in sorted order. The baseline materializes and sorts the full input before
taking that prefix.

![Time to read a short sorted prefix with lazy merge and with array materialization and sorting](./sorted-merge.png)

## Segmented trie

The `Map` receives the original string for exact matching. The tries split the string into segments inside the timer.
The longest-prefix baseline splits and rejoins shorter candidates for `Set` lookups. A full-key miss can resolve to a
shorter stored prefix.

![Segmented trie timings against Map for exact keys and Set for longest-prefix matching](./segmented-trie.png)

## Scalar sketches

The string query panels compare Knotkit with [bloom-filters 3.0.4](https://github.com/Callidon/bloom-filters) when both
implementations meet the same accuracy target. Each point is the median of seven timed batches normalized per query. The
lines show the range across batches. The HyperLogLog string baseline exceeded the 12% relative-error ceiling. The
[recorded samples](./sketch-results.json) record the exclusion.

![Scalar sketch query timings against bloom-filters with observed errors and accuracy targets](./scalar-sketch.png)

## Interface overhead

The interface-overhead run compares public Knotkit subpaths with handwritten JavaScript on road routing, sliding-window
minimum and median, and minimum spanning trees. The ratio of the two medians is what the public call path costs over the
same algorithm written inline. It records, per panel, the baseline algorithm, the Knotkit algorithm, and whether they
are the same, reports build and query separately, and shows the retained p50 ranges, capability exclusions, and rerun
agreement. The run uses native Node.js modules with the public `@knotkit/source` export condition. The loader transpiles
TypeScript before timing. Its capture is local data: the commands below write under the gitignored
`evidence/evaluations/`, so read the run you just made rather than a committed report.

```bash
bun run bench:overhead --output /tmp/knotkit-overhead-first
bun run bench:overhead --compare-with /tmp/knotkit-overhead-first/cells.json
bun run bench:overhead --panel mst --output /tmp/knotkit-overhead-mst
```

# Knotkit interface tax

Measured on Node.js 26.13.1 (V8 14.6.202.34-node.40), Apple M1 Pro · arm64, 10 logical cores. Source revision
`c379140dadb04c68782a28944680c0c872dbf1bb`, dirty working tree.

Build tax evidence at these sizes failed to reproduce in 7 cells, and query tax evidence held except in 3 cells. The
report marks those cells unstable and publishes directional claims only when both runs agree within the ratio bound.

Ratios divide Knotkit's median by the baseline median. Measurements show the Knotkit and baseline min–max p50 ranges in
milliseconds per invocation. Each cell retains both run summaries in `runs` after pairing. Raw p50 batches are stored
locally with SHA-256 digests. The top-level cell verdict mirrors the combined query verdict. [Cell data](./cells.json)

## Dense integer frontier

`dense-integer-priority-queue-min` names the domain that indexes the position table. `dense-indexed-priority-queue-min`
repeats the indexing property shared by all priority queues, and `typed-array-priority-queue-min` describes storage
without identifying the value domain. `denseIntegerMinPriorityQueue(capacity, keyOrder, entries?)` accepts capacities
from 0 through 2³¹ − 1. Out-of-domain pushes throw `INVALID_VALUE`. Pushing a resident value throws `DUPLICATE_VALUE`.
Binary and JSON retain capacity and exact heap order, with a one-million-slot wire capacity budget.

The matched packed-road replay missed its preregistered query target of `knotkit / baseline < 1.5`, measuring 1.82–2.13×
the handwritten baseline.

Adopting the dense frontier in `knotkit/graph` requires a guarantee of dense integer vertex IDs, a contract change
outside this pass.

## Road frontier control

Every row uses the same packed rows and seeded queries. The generic and dense checked arms share one loop and differ
only in the injected queue. The trusted arm omits the cost predicate on the already-validated nonnegative road fixtures.
The shipped graph Dijkstra rows still use the default frontier and include the graph reader and public API work.

| Fixture             | Search     | Comparison              | Run 1 ratio and p50 ranges (ms)               | Run 2 ratio and p50 ranges (ms)             | Published verdict |
| ------------------- | ---------- | ----------------------- | --------------------------------------------- | ------------------------------------------- | ----------------- |
| rome99.gr           | one-source | generic / handwritten   | 4.38× · slower<br>1.22–1.23 / 0.276–0.283     | 4.14× · slower<br>1.23–1.33 / 0.293–0.307   | knotkit-slower    |
| rome99.gr           | one-source | dense / handwritten     | 2.1× · slower<br>0.586–0.596 / 0.276–0.283    | 1.98× · slower<br>0.59–0.604 / 0.293–0.307  | knotkit-slower    |
| rome99.gr           | one-source | dense / generic         | 0.481× · faster<br>0.586–0.596 / 1.22–1.23    | 0.478× · faster<br>0.59–0.604 / 1.23–1.33   | knotkit-faster    |
| rome99.gr           | one-source | checked / trusted dense | 0.991× · indist.<br>0.586–0.596 / 0.588–0.594 | 1× · indist.<br>0.59–0.604 / 0.587–0.605    | indistinguishable |
| rome99.gr           | to-target  | generic / handwritten   | 4.28× · slower<br>1.15–1.17 / 0.263–0.28      | 4.33× · slower<br>1.16–1.17 / 0.266–0.285   | knotkit-slower    |
| rome99.gr           | to-target  | dense / handwritten     | 2.1× · slower<br>0.554–0.578 / 0.263–0.28     | 2.13× · slower<br>0.563–0.584 / 0.266–0.285 | knotkit-slower    |
| rome99.gr           | to-target  | dense / generic         | 0.49× · faster<br>0.554–0.578 / 1.15–1.17     | 0.491× · faster<br>0.563–0.584 / 1.16–1.17  | knotkit-faster    |
| rome99.gr           | to-target  | checked / trusted dense | 1× · indist.<br>0.554–0.578 / 0.56–0.607      | 1.02× · indist.<br>0.563–0.584 / 0.56–0.57  | indistinguishable |
| USA-road-d.NY.gr.gz | one-source | generic / handwritten   | 3.83× · slower<br>120–125 / 31–32.8           | 3.72× · slower<br>126–130 / 33.8–34.7       | knotkit-slower    |
| USA-road-d.NY.gr.gz | one-source | dense / handwritten     | 1.85× · slower<br>58.3–62.8 / 31–32.8         | 1.86× · slower<br>62.1–63.7 / 33.8–34.7     | knotkit-slower    |
| USA-road-d.NY.gr.gz | one-source | dense / generic         | 0.483× · faster<br>58.3–62.8 / 120–125        | 0.5× · faster<br>62.1–63.7 / 126–130        | knotkit-faster    |
| USA-road-d.NY.gr.gz | one-source | checked / trusted dense | 0.993× · indist.<br>58.3–62.8 / 58.6–61.7     | 1× · indist.<br>62.1–63.7 / 62.3–64         | indistinguishable |
| USA-road-d.NY.gr.gz | to-target  | generic / handwritten   | 3.65× · slower<br>42.1–44.7 / 11.2–12.3       | 3.53× · slower<br>44.3–53.6 / 12.6–13.3     | knotkit-slower    |
| USA-road-d.NY.gr.gz | to-target  | dense / handwritten     | 1.84× · slower<br>22.1–23.1 / 11.2–12.3       | 1.82× · slower<br>23–24.3 / 12.6–13.3       | knotkit-slower    |
| USA-road-d.NY.gr.gz | to-target  | dense / generic         | 0.504× · faster<br>22.1–23.1 / 42.1–44.7      | 0.514× · faster<br>23–24.3 / 44.3–53.6      | knotkit-faster    |
| USA-road-d.NY.gr.gz | to-target  | checked / trusted dense | 0.976× · indist.<br>22.1–23.1 / 21.5–23.3     | 1.02× · indist.<br>23–24.3 / 22.6–23.4      | indistinguishable |

Graph construction accepts finite negative edge weights. Removing the generic cost check would change how Dijkstra
rejects such edges. A custom cost callback also needs validation.

## Comparison with the superseded pilot

0 of 130 matched tax phases showed a ratio increase past both floors in both fresh captures relative to both previous
captures.

## Algorithm audit

| Panel                  | Scope                           | Baseline algorithm                                           | Knotkit algorithm                                            | Same algorithm | Evidence                                                                                                                      |
| ---------------------- | ------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------ | -------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| road-network           | build                           | Pack outgoing rows in input order                            | Normalize edges and construct canonical adjacency            | no             | The graph factories call normalizeEdges before building canonical rows; baselineGraph preserves input order in outgoing rows. |
| road-network           | query                           | Dijkstra with an indexed binary min-heap                     | Dijkstra with an indexed binary min-heap                     | yes            | Both search loops settle the minimum unsettled vertex and decrease the queued key on a shorter route.                         |
| sliding-window-minimum | build and query                 | Monotonic candidate deque over an Int32Array ring            | Monotonic candidate deque over knotkit/deque                 | yes            | Both expire the head, discard strictly larger tail candidates, and emit the leftmost minimum when its position changes.       |
| sliding-window-minimum | build and query against rescan  | Rescan on minimum expiry                                     | Monotonic candidate deque over knotkit/deque                 | no             | rescanMinima documents O(n × width) worst-case comparisons; monotonicDequeMinima documents O(n).                              |
| sliding-window-median  | ordered-map build and query     | Maintain a sorted window and select the lower rank           | Maintain a sorted window and select the lower rank           | yes            | sortedArrayMedians performs bound and splice per slide; orderedMapMedians uses delete, set and at over the active positions.  |
| sliding-window-median  | frequency-table build and query | Maintain a sorted window and select the lower rank           | Maintain key counts and select by cumulative frequency       | no             | frequencyMedians adds and subtracts counts and selects across them; sortedArrayMedians maintains individual sorted entries.   |
| mst                    | Prim build and query            | Floyd heapify and eager Prim with indexed decrease-key       | Floyd heapify and eager Prim with indexed decrease-key       | yes            | Both run prim with identical seed entries, comparator and updateKey calls; the queue arity varies by preset.                  |
| mst                    | Kruskal build and query         | Sorted-edge Kruskal with balanced path-compressed union-find | Sorted-edge Kruskal with balanced path-compressed union-find | yes            | Both call kruskal with the same sort and unite loop; the hand-written set balances by size and the presets by rank.           |

## Build-phase stability

| Scope                                          | Stable directional builds | Total build cells |
| ---------------------------------------------- | ------------------------: | ----------------: |
| Superseded pilot                               |                        39 |               119 |
| Batched builds admitted by the algorithm audit |                        41 |                71 |
| Overlapping comparisons, prior                 |                        39 |                67 |
| Overlapping comparisons, batched               |                        37 |                67 |

Both pilots batch the build phase. This run adds a dense Prim row and the road frontier controls.
[Superseded pilot](../c650c8ca4030/report.md)

## Interface tax

### Build verdicts

#### sliding-window-minimum

| Fixture                 | Workload | Knotkit       | Baseline                  | Run 1 ratio and ranges (ms)                            | Run 2 ratio and ranges (ms)                            | Published verdict                                                                                                             | Nearest `notFor`                                                                                                                                                                                                                                                                                   |
| ----------------------- | -------- | ------------- | ------------------------- | ------------------------------------------------------ | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| random (w=8)            | minimum  | array         | Monotonic Int32Array ring | 19.4× · indist.<br>0.00155–0.00395 / 9.89e-05–0.000107 | 17.3× · indist.<br>0.00161–0.00286 / 0.000104–0.000128 | indist.                                                                                                                       | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=8)            | minimum  | float64-array | Monotonic Int32Array ring | 16.6× · indist.<br>0.00163–0.00342 / 9.89e-05–0.000107 | 16.9× · slower<br>0.00163–0.00199 / 0.000104–0.000128  | unstable<br>Run 1 was indistinguishable. Run 2 was knotkit-slower.                                                            | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | array         | Monotonic Int32Array ring | 11.8× · slower<br>0.0037–0.00399 / 0.000296–0.000387   | 11.7× · slower<br>0.00381–0.00418 / 0.000302–0.000406  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | float64-array | Monotonic Int32Array ring | 12.2× · slower<br>0.00383–0.00415 / 0.000296–0.000387  | 11.7× · slower<br>0.00388–0.0044 / 0.000302–0.000406   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | array         | Monotonic Int32Array ring | 13.9× · slower<br>0.0125–0.0129 / 0.000844–0.000965    | 14.6× · slower<br>0.0134–0.0156 / 0.000909–0.000982    | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | float64-array | Monotonic Int32Array ring | 15.1× · slower<br>0.0135–0.0137 / 0.000844–0.000965    | 15.5× · slower<br>0.0141–0.0161 / 0.000909–0.000982    | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| increasing (w=8)        | minimum  | array         | Monotonic Int32Array ring | 15.5× · invalid<br>0.00122–0.00219 / 8.59e-05–0.000559 | 14.8× · invalid<br>0.00129–0.00147 / 8.59e-05–9.12e-05 | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=8)        | minimum  | float64-array | Monotonic Int32Array ring | 14.6× · invalid<br>0.00123–0.00284 / 8.59e-05–0.000559 | 14.7× · invalid<br>0.0013–0.00143 / 8.59e-05–9.12e-05  | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | array         | Monotonic Int32Array ring | 8.74× · invalid<br>0.00251–0.00362 / 0.000284–0.000318 | 9.88× · invalid<br>0.00273–0.00293 / 0.000287–0.000306 | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | float64-array | Monotonic Int32Array ring | 10.7× · invalid<br>0.00294–0.00402 / 0.000284–0.000318 | 11.9× · invalid<br>0.00323–0.00353 / 0.000287–0.000306 | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | array         | Monotonic Int32Array ring | 9.02× · invalid<br>0.00722–0.00732 / 0.00074–0.000832  | 10.4× · invalid<br>0.00802–0.0103 / 0.000792–0.000845  | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | float64-array | Monotonic Int32Array ring | 10.2× · invalid<br>0.00807–0.00846 / 0.00074–0.000832  | 12.1× · invalid<br>0.00918–0.0104 / 0.000792–0.000845  | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| decreasing (w=8)        | minimum  | array         | Monotonic Int32Array ring | 21.3× · slower<br>0.00153–0.00162 / 7.29e-05–8.59e-05  | 21× · slower<br>0.00143–0.00177 / 7.55e-05–7.94e-05    | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=8)        | minimum  | float64-array | Monotonic Int32Array ring | 21.4× · slower<br>0.00154–0.00159 / 7.29e-05–8.59e-05  | 20.4× · slower<br>0.00143–0.00161 / 7.55e-05–7.94e-05  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | array         | Monotonic Int32Array ring | 10.4× · slower<br>0.00303–0.00311 / 0.000286–0.000331  | 11× · slower<br>0.00321–0.00358 / 0.000302–0.000333    | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | float64-array | Monotonic Int32Array ring | 10.6× · slower<br>0.00306–0.00313 / 0.000286–0.000331  | 11.2× · slower<br>0.00331–0.00351 / 0.000302–0.000333  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | array         | Monotonic Int32Array ring | 10.9× · slower<br>0.00879–0.00925 / 0.000802–0.00096   | 11.6× · slower<br>0.0101–0.0105 / 0.000849–0.00093     | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | float64-array | Monotonic Int32Array ring | 11.2× · slower<br>0.00909–0.00929 / 0.000802–0.00096   | 11.9× · slower<br>0.0104–0.011 / 0.000849–0.00093      | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | array         | Monotonic Int32Array ring | 19.9× · slower<br>0.0015–0.00154 / 7.55e-05–7.56e-05   | 19.7× · slower<br>0.00156–0.00165 / 7.94e-05–8.2e-05   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | float64-array | Monotonic Int32Array ring | 20.1× · slower<br>0.00151–0.00153 / 7.55e-05–7.56e-05  | 19.9× · slower<br>0.00159–0.00168 / 7.94e-05–8.2e-05   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | array         | Monotonic Int32Array ring | 11.8× · slower<br>0.00339–0.00366 / 0.000289–0.00035   | 11× · slower<br>0.00372–0.00414 / 0.00035–0.000415     | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | float64-array | Monotonic Int32Array ring | 12.3× · slower<br>0.00354–0.00377 / 0.000289–0.00035   | 10.8× · slower<br>0.00383–0.00415 / 0.00035–0.000415   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | array         | Monotonic Int32Array ring | 12.5× · slower<br>0.0112–0.0114 / 0.000846–0.000922    | 13.2× · slower<br>0.0123–0.0126 / 0.000918–0.00102     | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | float64-array | Monotonic Int32Array ring | 13.9× · slower<br>0.0123–0.013 / 0.000846–0.000922     | 14.4× · slower<br>0.0133–0.0139 / 0.000918–0.00102     | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |

#### sliding-window-median

| Fixture                  | Workload | Knotkit           | Baseline                | Run 1 ratio and ranges (ms)                            | Run 2 ratio and ranges (ms)                            | Published verdict | Nearest `notFor`                                                                                            |
| ------------------------ | -------- | ----------------- | ----------------------- | ------------------------------------------------------ | ------------------------------------------------------ | ----------------- | ----------------------------------------------------------------------------------------------------------- |
| random (w=8)             | median   | indexed-skip-list | Maintained sorted array | 8.15× · indist.<br>0.00144–0.00371 / 0.000219–0.000492 | 9.61× · indist.<br>0.00146–0.00394 / 0.000225–0.000428 | indist.           | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=32)            | median   | indexed-skip-list | Maintained sorted array | 3.89× · indist.<br>0.00405–0.00993 / 0.00109–0.00119   | 3.76× · indist.<br>0.00421–0.0124 / 0.0011–0.00124     | indist.           | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=128)           | median   | indexed-skip-list | Maintained sorted array | 3.36× · slower<br>0.0224–0.0289 / 0.00664–0.00685      | 3.57× · slower<br>0.0231–0.0289 / 0.00691–0.00821      | slower            | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=1024)          | median   | indexed-skip-list | Maintained sorted array | 3.49× · slower<br>0.305–0.353 / 0.0969–0.099           | 3.69× · slower<br>0.333–0.371 / 0.0992–0.106           | slower            | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=4096)          | median   | indexed-skip-list | Maintained sorted array | 3.34× · slower<br>1.62–1.7 / 0.484–0.499               | 3.53× · slower<br>1.74–1.8 / 0.504–0.515               | slower            | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=8)         | median   | indexed-skip-list | Maintained sorted array | 8.95× · slower<br>0.00121–0.00128 / 0.000138–0.000141  | 8.92× · slower<br>0.00121–0.00133 / 0.000138–0.000165  | slower            | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=32)        | median   | indexed-skip-list | Maintained sorted array | 10.9× · indist.<br>0.00418–0.0126 / 0.000396–0.00043   | 12.4× · indist.<br>0.00413–0.013 / 0.000385–0.00043    | indist.           | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=128)       | median   | indexed-skip-list | Maintained sorted array | 15× · slower<br>0.0201–0.0211 / 0.00137–0.00146        | 15.3× · slower<br>0.0208–0.0224 / 0.00139–0.00146      | slower            | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=1024)      | median   | indexed-skip-list | Maintained sorted array | 28.7× · slower<br>0.304–0.316 / 0.0105–0.0117          | 25.9× · slower<br>0.275–0.34 / 0.0109–0.0112           | slower            | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=4096)      | median   | indexed-skip-list | Maintained sorted array | 30.7× · slower<br>1.26–1.27 / 0.0412–0.0421            | 30.4× · slower<br>1.22–1.29 / 0.0419–0.0435            | slower            | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=8)    | median   | indexed-skip-list | Maintained sorted array | 5.18× · indist.<br>0.00108–0.00306 / 0.000207–0.00025  | 6.17× · indist.<br>0.0012–0.0044 / 0.00021–0.000254    | indist.           | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=32)   | median   | indexed-skip-list | Maintained sorted array | 3.43× · slower<br>0.00362–0.00368 / 0.00104–0.00106    | 3.66× · slower<br>0.00393–0.00457 / 0.00108–0.00112    | slower            | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=128)  | median   | indexed-skip-list | Maintained sorted array | 3.77× · slower<br>0.0207–0.0219 / 0.00556–0.00613      | 3.91× · slower<br>0.0223–0.0239 / 0.00568–0.00612      | slower            | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=1024) | median   | indexed-skip-list | Maintained sorted array | 5.94× · slower<br>0.357–0.416 / 0.0601–0.0649          | 5.52× · slower<br>0.34–0.358 / 0.0633–0.0677           | slower            | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=4096) | median   | indexed-skip-list | Maintained sorted array | 5.38× · slower<br>1.41–1.44 / 0.263–0.271              | 5.08× · slower<br>1.42–1.47 / 0.274–0.289              | slower            | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |

#### mst

| Fixture                    | Workload | Knotkit          | Baseline                 | Run 1 ratio and ranges (ms)                           | Run 2 ratio and ranges (ms)                         | Published verdict                                                  | Nearest `notFor`                                                                                                  |
| -------------------------- | -------- | ---------------- | ------------------------ | ----------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| input_random_33_1000.txt   | prim     | binary           | Binary decrease-key heap | 1.03× · indist.<br>0.0841–0.093 / 0.083–0.0848        | 1.03× · indist.<br>0.0888–0.0948 / 0.0842–0.0883    | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | dense-integer    | Binary decrease-key heap | 0.573× · faster<br>0.0478–0.0486 / 0.083–0.0848       | 0.55× · faster<br>0.0473–0.0489 / 0.0842–0.0883     | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | k=2              | Binary decrease-key heap | 1.04× · indist.<br>0.0859–0.0878 / 0.083–0.0848       | 1.03× · indist.<br>0.0876–0.093 / 0.0842–0.0883     | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | k=4              | Binary decrease-key heap | 1.03× · indist.<br>0.0858–0.092 / 0.083–0.0848        | 1.03× · indist.<br>0.0859–0.0942 / 0.0842–0.0883    | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | k=8              | Binary decrease-key heap | 1.03× · indist.<br>0.0859–0.0883 / 0.083–0.0848       | 1.01× · indist.<br>0.0857–0.0923 / 0.0842–0.0883    | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | kruskal  | indexed          | Dense union-find         | 0.951× · indist.<br>0.00144–0.00312 / 0.00156–0.00299 | 0.86× · indist.<br>0.00137–0.0021 / 0.00158–0.00296 | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_33_1000.txt   | kruskal  | object           | Dense union-find         | 35.7× · indist.<br>0.0666–0.0738 / 0.00156–0.00299    | 34.5× · indist.<br>0.0671–0.0692 / 0.00158–0.00296  | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_33_1000.txt   | kruskal  | struct-of-arrays | Dense union-find         | 35.6× · indist.<br>0.0659–0.0671 / 0.00156–0.00299    | 34.8× · indist.<br>0.0676–0.0697 / 0.00158–0.00296  | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_49_10000.txt  | prim     | binary           | Binary decrease-key heap | 0.886× · faster<br>1.09–1.11 / 1.24–1.27              | 0.871× · faster<br>1.13–1.15 / 1.31–1.36            | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | dense-integer    | Binary decrease-key heap | 0.381× · faster<br>0.471–0.492 / 1.24–1.27            | 0.379× · faster<br>0.493–0.504 / 1.31–1.36          | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | k=2              | Binary decrease-key heap | 0.895× · faster<br>1.1–1.11 / 1.24–1.27               | 0.886× · faster<br>1.16–1.18 / 1.31–1.36            | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | k=4              | Binary decrease-key heap | 0.893× · faster<br>1.1–1.12 / 1.24–1.27               | 0.879× · faster<br>1.14–1.2 / 1.31–1.36             | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | k=8              | Binary decrease-key heap | 0.886× · faster<br>1.09–1.11 / 1.24–1.27              | 0.882× · faster<br>1.14–1.19 / 1.31–1.36            | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | kruskal  | indexed          | Dense union-find         | 0.741× · faster<br>0.012–0.0132 / 0.0168–0.0185       | 0.724× · faster<br>0.0127–0.0137 / 0.0168–0.0185    | faster                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_49_10000.txt  | kruskal  | object           | Dense union-find         | 56.9× · slower<br>0.966–0.985 / 0.0168–0.0185         | 49.1× · slower<br>0.876–0.889 / 0.0168–0.0185       | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_49_10000.txt  | kruskal  | struct-of-arrays | Dense union-find         | 44.2× · slower<br>0.755–0.809 / 0.0168–0.0185         | 46.6× · slower<br>0.82–0.856 / 0.0168–0.0185        | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_57_40000.txt  | prim     | binary           | Binary decrease-key heap | 0.896× · faster<br>5.11–5.24 / 5.59–5.86              | 0.931× · indist.<br>5.65–5.88 / 6.06–6.54           | unstable<br>Run 1 was knotkit-faster. Run 2 was indistinguishable. | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | dense-integer    | Binary decrease-key heap | 0.323× · faster<br>1.86–1.87 / 5.59–5.86              | 0.312× · faster<br>1.9–1.97 / 6.06–6.54             | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | k=2              | Binary decrease-key heap | 0.903× · indist.<br>5.14–5.27 / 5.59–5.86             | 0.929× · indist.<br>5.75–5.89 / 6.06–6.54           | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | k=4              | Binary decrease-key heap | 0.899× · faster<br>5.09–5.25 / 5.59–5.86              | 0.932× · indist.<br>5.74–5.83 / 6.06–6.54           | unstable<br>Run 1 was knotkit-faster. Run 2 was indistinguishable. | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | k=8              | Binary decrease-key heap | 0.898× · faster<br>5.09–5.2 / 5.59–5.86               | 0.941× · indist.<br>5.59–6.01 / 6.06–6.54           | unstable<br>Run 1 was knotkit-faster. Run 2 was indistinguishable. | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | kruskal  | indexed          | Dense union-find         | 0.818× · faster<br>0.0399–0.0432 / 0.0497–0.0546      | 0.814× · faster<br>0.0422–0.0459 / 0.0546–0.0567    | faster                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_57_40000.txt  | kruskal  | object           | Dense union-find         | 83.6× · slower<br>4.2–4.39 / 0.0497–0.0546            | 72.9× · slower<br>3.99–4.1 / 0.0546–0.0567          | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_57_40000.txt  | kruskal  | struct-of-arrays | Dense union-find         | 68.8× · slower<br>3.34–3.5 / 0.0497–0.0546            | 68.2× · slower<br>3.57–3.86 / 0.0546–0.0567         | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_65_100000.txt | prim     | binary           | Binary decrease-key heap | 0.934× · indist.<br>15.5–17.2 / 16.7–17.7             | 0.942× · indist.<br>18.3–19 / 19.5–19.9             | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | dense-integer    | Binary decrease-key heap | 0.272× · faster<br>4.7–4.85 / 16.7–17.7               | 0.251× · faster<br>4.87–4.93 / 19.5–19.9            | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | k=2              | Binary decrease-key heap | 0.921× · indist.<br>15.7–17.2 / 16.7–17.7             | 0.964× · indist.<br>18.4–19.1 / 19.5–19.9           | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | k=4              | Binary decrease-key heap | 0.918× · indist.<br>15.5–16.9 / 16.7–17.7             | 0.971× · indist.<br>18.4–19.2 / 19.5–19.9           | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | k=8              | Binary decrease-key heap | 0.91× · indist.<br>15.5–16.6 / 16.7–17.7              | 0.938× · indist.<br>18.2–19 / 19.5–19.9             | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | kruskal  | indexed          | Dense union-find         | 0.791× · indist.<br>0.108–0.153 / 0.14–0.215          | 0.781× · faster<br>0.106–0.122 / 0.134–0.144        | unstable<br>Run 1 was indistinguishable. Run 2 was knotkit-faster. | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_65_100000.txt | kruskal  | object           | Dense union-find         | 89.8× · indist.<br>11.3–14.7 / 0.14–0.215             | 74.7× · slower<br>10.2–10.8 / 0.134–0.144           | unstable<br>Run 1 was indistinguishable. Run 2 was knotkit-slower. | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_65_100000.txt | kruskal  | struct-of-arrays | Dense union-find         | 74.6× · indist.<br>9.24–14.3 / 0.14–0.215             | 69.2× · slower<br>9.31–10.3 / 0.134–0.144           | unstable<br>Run 1 was indistinguishable. Run 2 was knotkit-slower. | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |

### Query verdicts

#### road-network

| Fixture             | Workload   | Knotkit               | Baseline                 | Run 1 ratio and ranges (ms)               | Run 2 ratio and ranges (ms)               | Published verdict | Nearest `notFor`                                                                                 |
| ------------------- | ---------- | --------------------- | ------------------------ | ----------------------------------------- | ----------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------ |
| rome99.gr           | one-source | adjacency-list        | Packed rows and Dijkstra | 4.23× · slower<br>1.22–1.23 / 0.283–0.367 | 4.29× · slower<br>1.24–1.27 / 0.289–0.357 | slower            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| rome99.gr           | one-source | compressed-sparse-row | Packed rows and Dijkstra | 4.28× · slower<br>1.22–1.27 / 0.283–0.367 | 4.31× · slower<br>1.25–1.3 / 0.289–0.357  | slower            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| rome99.gr           | to-target  | adjacency-list        | Packed rows and Dijkstra | 4.14× · slower<br>1.14–1.16 / 0.272–0.327 | 4.08× · slower<br>1.16–1.18 / 0.277–0.339 | slower            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| rome99.gr           | to-target  | compressed-sparse-row | Packed rows and Dijkstra | 4.12× · slower<br>1.14–1.16 / 0.272–0.327 | 4.1× · slower<br>1.16–1.19 / 0.277–0.339  | slower            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | one-source | adjacency-list        | Packed rows and Dijkstra | 3.88× · slower<br>121–123 / 30.5–33.1     | 3.83× · slower<br>125–129 / 32.4–33.6     | slower            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | one-source | compressed-sparse-row | Packed rows and Dijkstra | 3.94× · slower<br>122–126 / 30.5–33.1     | 3.81× · slower<br>126–129 / 32.4–33.6     | slower            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | to-target  | adjacency-list        | Packed rows and Dijkstra | 3.8× · slower<br>43.4–44.7 / 11.2–11.9    | 3.6× · slower<br>44.3–45.5 / 12.1–12.6    | slower            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | to-target  | compressed-sparse-row | Packed rows and Dijkstra | 3.82× · slower<br>42.1–44.5 / 11.2–11.9   | 3.57× · slower<br>43.8–45.6 / 12.1–12.6   | slower            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |

#### sliding-window-minimum

| Fixture                 | Workload | Knotkit       | Baseline                  | Run 1 ratio and ranges (ms)                | Run 2 ratio and ranges (ms)                | Published verdict                                                                                                             | Nearest `notFor`                                                                                                                                                                                                                                                                                   |
| ----------------------- | -------- | ------------- | ------------------------- | ------------------------------------------ | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| random (w=8)            | minimum  | array         | Monotonic Int32Array ring | 6.96× · slower<br>1.61–1.68 / 0.23–0.243   | 7.19× · slower<br>1.71–1.83 / 0.243–0.252  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=8)            | minimum  | float64-array | Monotonic Int32Array ring | 7.37× · slower<br>1.71–1.75 / 0.23–0.243   | 7.43× · slower<br>1.8–1.84 / 0.243–0.252   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | array         | Monotonic Int32Array ring | 7.02× · slower<br>1.59–1.65 / 0.225–0.234  | 7.26× · slower<br>1.75–1.78 / 0.236–0.248  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | float64-array | Monotonic Int32Array ring | 7.63× · slower<br>1.72–1.77 / 0.225–0.234  | 7.6× · slower<br>1.84–1.88 / 0.236–0.248   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | array         | Monotonic Int32Array ring | 7.27× · slower<br>1.59–1.62 / 0.219–0.224  | 7.49× · slower<br>1.76–1.78 / 0.233–0.239  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | float64-array | Monotonic Int32Array ring | 7.86× · slower<br>1.73–1.74 / 0.219–0.224  | 7.87× · slower<br>1.86–1.88 / 0.233–0.239  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| increasing (w=8)        | minimum  | array         | Monotonic Int32Array ring | 7.23× · invalid<br>1.06–1.07 / 0.147–0.148 | 8.02× · invalid<br>1.18–1.2 / 0.147–0.162  | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=8)        | minimum  | float64-array | Monotonic Int32Array ring | 7.67× · invalid<br>1.13–1.13 / 0.147–0.148 | 8.27× · invalid<br>1.22–1.24 / 0.147–0.162 | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | array         | Monotonic Int32Array ring | 7.26× · invalid<br>1.06–1.06 / 0.146–0.15  | 8.13× · invalid<br>1.18–1.2 / 0.147–0.151  | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | float64-array | Monotonic Int32Array ring | 7.7× · invalid<br>1.11–1.13 / 0.146–0.15   | 8.37× · invalid<br>1.22–1.24 / 0.147–0.151 | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | array         | Monotonic Int32Array ring | 7.39× · invalid<br>1.04–1.06 / 0.143–0.146 | 8.07× · invalid<br>1.16–1.18 / 0.146–0.147 | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | float64-array | Monotonic Int32Array ring | 7.86× · invalid<br>1.1–1.13 / 0.143–0.146  | 8.29× · invalid<br>1.21–1.22 / 0.146–0.147 | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| decreasing (w=8)        | minimum  | array         | Monotonic Int32Array ring | 8.17× · slower<br>1.18–1.21 / 0.148–0.154  | 8.91× · slower<br>1.33–1.35 / 0.15–0.156   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=8)        | minimum  | float64-array | Monotonic Int32Array ring | 8.58× · slower<br>1.26–1.27 / 0.148–0.154  | 9.11× · slower<br>1.36–1.38 / 0.15–0.156   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | array         | Monotonic Int32Array ring | 8.16× · slower<br>1.2–1.21 / 0.148–0.148   | 8.75× · slower<br>1.32–1.35 / 0.15–0.156   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | float64-array | Monotonic Int32Array ring | 8.56× · slower<br>1.25–1.27 / 0.148–0.148  | 8.93× · slower<br>1.35–1.38 / 0.15–0.156   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | array         | Monotonic Int32Array ring | 8.16× · slower<br>1.18–1.2 / 0.144–0.147   | 8.59× · slower<br>1.3–1.33 / 0.149–0.157   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | float64-array | Monotonic Int32Array ring | 8.58× · slower<br>1.24–1.26 / 0.144–0.147  | 8.87× · slower<br>1.35–1.4 / 0.149–0.157   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | array         | Monotonic Int32Array ring | 5.95× · slower<br>1.57–1.59 / 0.262–0.269  | 6.3× · slower<br>1.71–1.76 / 0.262–0.283   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | float64-array | Monotonic Int32Array ring | 6.45× · slower<br>1.68–1.72 / 0.262–0.269  | 6.64× · slower<br>1.78–1.83 / 0.262–0.283  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | array         | Monotonic Int32Array ring | 6.34× · slower<br>1.56–1.59 / 0.247–0.255  | 6.71× · slower<br>1.7–1.76 / 0.255–0.278   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | float64-array | Monotonic Int32Array ring | 6.85× · slower<br>1.71–1.71 / 0.247–0.255  | 7.15× · slower<br>1.77–1.88 / 0.255–0.278  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | array         | Monotonic Int32Array ring | 6.49× · slower<br>1.55–1.58 / 0.24–0.245   | 6.87× · slower<br>1.7–1.76 / 0.248–0.261   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | float64-array | Monotonic Int32Array ring | 6.99× · slower<br>1.67–1.71 / 0.24–0.245   | 7.06× · slower<br>1.77–1.86 / 0.248–0.261  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |

#### sliding-window-median

| Fixture                  | Workload | Knotkit           | Baseline                | Run 1 ratio and ranges (ms)              | Run 2 ratio and ranges (ms)               | Published verdict                                                  | Nearest `notFor`                                                                                            |
| ------------------------ | -------- | ----------------- | ----------------------- | ---------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| random (w=8)             | median   | indexed-skip-list | Maintained sorted array | 3.68× · slower<br>6.56–7.16 / 1.82–1.85  | 3.66× · slower<br>6.96–7.58 / 1.88–1.95   | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=32)            | median   | indexed-skip-list | Maintained sorted array | 3.04× · slower<br>8.16–8.42 / 2.74–2.75  | 3.03× · slower<br>8.44–8.96 / 2.82–2.94   | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=128)           | median   | indexed-skip-list | Maintained sorted array | 2.49× · slower<br>9.54–9.66 / 3.85–3.94  | 2.48× · slower<br>9.81–9.96 / 3.98–4.04   | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=1024)          | median   | indexed-skip-list | Maintained sorted array | 1.89× · slower<br>11.7–12.1 / 6.17–6.38  | 1.89× · slower<br>12.3–12.9 / 6.51–6.64   | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=4096)          | median   | indexed-skip-list | Maintained sorted array | 1.2× · slower<br>12.1–12.8 / 9.89–10.1   | 1.34× · slower<br>13.3–14.2 / 10.3–12     | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=8)         | median   | indexed-skip-list | Maintained sorted array | 5.26× · slower<br>5.8–6.15 / 1.1–1.18    | 5.48× · slower<br>6.03–6.6 / 1.15–1.18    | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=32)        | median   | indexed-skip-list | Maintained sorted array | 4.77× · slower<br>7.17–7.76 / 1.5–1.55   | 4.78× · slower<br>7.49–8.56 / 1.56–1.61   | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=128)       | median   | indexed-skip-list | Maintained sorted array | 3.17× · slower<br>7.56–7.82 / 2.44–2.46  | 3.3× · slower<br>8.01–8.61 / 2.5–2.6      | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=1024)      | median   | indexed-skip-list | Maintained sorted array | 1.63× · slower<br>7.41–7.72 / 4.53–4.68  | 1.88× · slower<br>8.94–9.34 / 4.75–4.98   | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=4096)      | median   | indexed-skip-list | Maintained sorted array | 0.848× · faster<br>6.61–7.09 / 8.21–8.56 | 0.921× · indist.<br>7.72–8.42 / 8.48–8.89 | unstable<br>Run 1 was knotkit-faster. Run 2 was indistinguishable. | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=8)    | median   | indexed-skip-list | Maintained sorted array | 3.23× · slower<br>5.35–5.51 / 1.65–1.75  | 4.08× · slower<br>7.01–7.39 / 1.71–1.78   | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=32)   | median   | indexed-skip-list | Maintained sorted array | 2.95× · slower<br>6.85–7.07 / 2.32–2.36  | 3.54× · slower<br>8.54–8.78 / 2.42–2.53   | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=128)  | median   | indexed-skip-list | Maintained sorted array | 2.4× · slower<br>7.65–7.87 / 3.18–3.26   | 2.78× · slower<br>8.74–9.63 / 3.31–3.39   | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=1024) | median   | indexed-skip-list | Maintained sorted array | 1.64× · slower<br>8.51–8.91 / 5.18–5.67  | 1.86× · slower<br>9.88–10.4 / 5.4–5.56    | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=4096) | median   | indexed-skip-list | Maintained sorted array | 0.934× · indist.<br>8.06–8.3 / 8.65–8.86 | 1.02× · indist.<br>9.09–9.89 / 9.01–9.18  | indist.                                                            | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |

#### mst

| Fixture                    | Workload | Knotkit          | Baseline                 | Run 1 ratio and ranges (ms)                   | Run 2 ratio and ranges (ms)                 | Published verdict                                                  | Nearest `notFor`                                                                                                  |
| -------------------------- | -------- | ---------------- | ------------------------ | --------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| input_random_33_1000.txt   | prim     | binary           | Binary decrease-key heap | 0.794× · faster<br>0.888–0.903 / 1.11–1.14    | 0.792× · faster<br>0.911–0.927 / 1.15–1.23  | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | dense-integer    | Binary decrease-key heap | 0.378× · faster<br>0.419–0.444 / 1.11–1.14    | 0.371× · faster<br>0.426–0.441 / 1.15–1.23  | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | k=2              | Binary decrease-key heap | 0.875× · faster<br>0.972–1 / 1.11–1.14        | 0.867× · faster<br>0.994–1.02 / 1.15–1.23   | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | k=4              | Binary decrease-key heap | 0.723× · faster<br>0.807–0.836 / 1.11–1.14    | 0.723× · faster<br>0.83–0.848 / 1.15–1.23   | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | k=8              | Binary decrease-key heap | 0.708× · faster<br>0.793–0.817 / 1.11–1.14    | 0.707× · faster<br>0.812–0.862 / 1.15–1.23  | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | kruskal  | indexed          | Dense union-find         | 0.997× · indist.<br>0.209–0.248 / 0.207–0.234 | 1× · indist.<br>0.213–0.252 / 0.216–0.248   | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_33_1000.txt   | kruskal  | object           | Dense union-find         | 1.35× · slower<br>0.283–0.301 / 0.207–0.234   | 1.33× · slower<br>0.295–0.301 / 0.216–0.248 | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_33_1000.txt   | kruskal  | struct-of-arrays | Dense union-find         | 1.32× · slower<br>0.279–0.29 / 0.207–0.234    | 1.32× · slower<br>0.287–0.306 / 0.216–0.248 | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_49_10000.txt  | prim     | binary           | Binary decrease-key heap | 0.81× · faster<br>11.2–11.3 / 13.8–14         | 0.815× · faster<br>12.3–12.6 / 15–15.5      | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | dense-integer    | Binary decrease-key heap | 0.397× · faster<br>5.49–5.66 / 13.8–14        | 0.38× · faster<br>5.72–5.82 / 15–15.5       | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | k=2              | Binary decrease-key heap | 0.895× · faster<br>12.4–12.4 / 13.8–14        | 0.908× · indist.<br>13.5–14.2 / 15–15.5     | unstable<br>Run 1 was knotkit-faster. Run 2 was indistinguishable. | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | k=4              | Binary decrease-key heap | 0.716× · faster<br>9.87–9.94 / 13.8–14        | 0.723× · faster<br>10.9–11.2 / 15–15.5      | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | k=8              | Binary decrease-key heap | 0.701× · faster<br>9.68–10.4 / 13.8–14        | 0.721× · faster<br>10.5–11 / 15–15.5        | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | kruskal  | indexed          | Dense union-find         | 1× · indist.<br>2.82–2.83 / 2.79–2.85         | 1× · indist.<br>2.97–3.08 / 2.95–2.99       | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_49_10000.txt  | kruskal  | object           | Dense union-find         | 1.32× · slower<br>3.67–3.74 / 2.79–2.85       | 1.36× · slower<br>3.92–4.13 / 2.95–2.99     | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_49_10000.txt  | kruskal  | struct-of-arrays | Dense union-find         | 1.25× · slower<br>3.51–3.55 / 2.79–2.85       | 1.28× · slower<br>3.73–3.84 / 2.95–2.99     | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_57_40000.txt  | prim     | binary           | Binary decrease-key heap | 0.845× · faster<br>59.5–61 / 70.3–71.7        | 0.887× · indist.<br>77.7–92.4 / 86.9–94.2   | unstable<br>Run 1 was knotkit-faster. Run 2 was indistinguishable. | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | dense-integer    | Binary decrease-key heap | 0.364× · faster<br>25.7–27.7 / 70.3–71.7      | 0.318× · faster<br>27.9–28.8 / 86.9–94.2    | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | k=2              | Binary decrease-key heap | 0.931× · indist.<br>65.1–66.4 / 70.3–71.7     | 0.967× · indist.<br>84–92 / 86.9–94.2       | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | k=4              | Binary decrease-key heap | 0.735× · faster<br>51.6–52.9 / 70.3–71.7      | 0.763× · faster<br>66–79.1 / 86.9–94.2      | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | k=8              | Binary decrease-key heap | 0.715× · faster<br>49.2–52.9 / 70.3–71.7      | 0.781× · faster<br>66–70.7 / 86.9–94.2      | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | kruskal  | indexed          | Dense union-find         | 1× · indist.<br>12.9–13.1 / 12.9–13           | 0.987× · indist.<br>13.5–13.9 / 13.7–14.4   | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_57_40000.txt  | kruskal  | object           | Dense union-find         | 1.31× · slower<br>16.9–17.6 / 12.9–13         | 1.35× · slower<br>18.4–19.7 / 13.7–14.4     | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_57_40000.txt  | kruskal  | struct-of-arrays | Dense union-find         | 1.24× · slower<br>16–16.1 / 12.9–13           | 1.25× · slower<br>17.2–17.4 / 13.7–14.4     | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_65_100000.txt | prim     | binary           | Binary decrease-key heap | 0.841× · indist.<br>210–247 / 230–278         | 0.913× · indist.<br>277–283 / 303–307       | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | dense-integer    | Binary decrease-key heap | 0.294× · faster<br>72.1–77.7 / 230–278        | 0.264× · faster<br>79.3–81.8 / 303–307      | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | k=2              | Binary decrease-key heap | 0.983× · indist.<br>224–257 / 230–278         | 0.993× · indist.<br>300–304 / 303–307       | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | k=4              | Binary decrease-key heap | 0.737× · faster<br>174–207 / 230–278          | 0.771× · faster<br>233–246 / 303–307        | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | k=8              | Binary decrease-key heap | 0.679× · faster<br>164–216 / 230–278          | 0.731× · faster<br>221–236 / 303–307        | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | kruskal  | indexed          | Dense union-find         | 0.994× · indist.<br>35.1–36.4 / 36–36.2       | 0.994× · indist.<br>37–37.6 / 37.1–38       | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_65_100000.txt | kruskal  | object           | Dense union-find         | 1.72× · slower<br>58.3–66.5 / 36–36.2         | 1.65× · slower<br>60.5–63.6 / 37.1–38       | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_65_100000.txt | kruskal  | struct-of-arrays | Dense union-find         | 1.34× · slower<br>46.2–50.4 / 36–36.2         | 1.33× · slower<br>48.3–50.4 / 37.1–38       | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |

## Algorithm choice

These pairs compare different algorithms or build work. Their timings describe that choice.

### Build verdicts

#### road-network

| Fixture             | Workload   | Knotkit               | Baseline                 | Run 1 ratio and ranges (ms)                            | Run 2 ratio and ranges (ms)                             | Published verdict | Nearest `notFor`                                                                                 |
| ------------------- | ---------- | --------------------- | ------------------------ | ------------------------------------------------------ | ------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------ |
| rome99.gr           | one-source | adjacency-list        | Packed rows and Dijkstra | 7.27× · algorithm-choice<br>0.356–0.367 / 0.0478–0.053 | 7.26× · algorithm-choice<br>0.355–0.367 / 0.0489–0.0506 | algorithm-choice  | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| rome99.gr           | one-source | compressed-sparse-row | Packed rows and Dijkstra | 4.85× · algorithm-choice<br>0.236–0.243 / 0.0478–0.053 | 4.77× · algorithm-choice<br>0.235–0.238 / 0.0489–0.0506 | algorithm-choice  | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| rome99.gr           | to-target  | adjacency-list        | Packed rows and Dijkstra | 7.27× · algorithm-choice<br>0.356–0.367 / 0.0478–0.053 | 7.26× · algorithm-choice<br>0.355–0.367 / 0.0489–0.0506 | algorithm-choice  | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| rome99.gr           | to-target  | compressed-sparse-row | Packed rows and Dijkstra | 4.85× · algorithm-choice<br>0.236–0.243 / 0.0478–0.053 | 4.77× · algorithm-choice<br>0.235–0.238 / 0.0489–0.0506 | algorithm-choice  | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | one-source | adjacency-list        | Packed rows and Dijkstra | 7.33× · algorithm-choice<br>27.5–29.3 / 3.78–3.98      | 7.48× · algorithm-choice<br>28.8–29.5 / 3.81–3.89       | algorithm-choice  | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | one-source | compressed-sparse-row | Packed rows and Dijkstra | 4.97× · algorithm-choice<br>18.7–19.3 / 3.78–3.98      | 5.01× · algorithm-choice<br>19.2–19.9 / 3.81–3.89       | algorithm-choice  | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | to-target  | adjacency-list        | Packed rows and Dijkstra | 7.33× · algorithm-choice<br>27.5–29.3 / 3.78–3.98      | 7.48× · algorithm-choice<br>28.8–29.5 / 3.81–3.89       | algorithm-choice  | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | to-target  | compressed-sparse-row | Packed rows and Dijkstra | 4.97× · algorithm-choice<br>18.7–19.3 / 3.78–3.98      | 5.01× · algorithm-choice<br>19.2–19.9 / 3.81–3.89       | algorithm-choice  | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |

#### sliding-window-minimum

| Fixture                 | Workload | Knotkit       | Baseline         | Run 1 ratio and ranges (ms)                                     | Run 2 ratio and ranges (ms)                                     | Published verdict | Nearest `notFor`                                                                                                                                                                                                                                                                                   |
| ----------------------- | -------- | ------------- | ---------------- | --------------------------------------------------------------- | --------------------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| random (w=8)            | minimum  | array         | Rescan on expiry | 54.2× · algorithm-choice<br>0.00155–0.00395 / 3.39e-05–0.000188 | 47.4× · algorithm-choice<br>0.00161–0.00286 / 3.64e-05–0.000279 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=8)            | minimum  | float64-array | Rescan on expiry | 46.2× · algorithm-choice<br>0.00163–0.00342 / 3.39e-05–0.000188 | 46.2× · algorithm-choice<br>0.00163–0.00199 / 3.64e-05–0.000279 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | array         | Rescan on expiry | 95.5× · algorithm-choice<br>0.0037–0.00399 / 3.91e-05–4.17e-05  | 96.9× · algorithm-choice<br>0.00381–0.00418 / 4.17e-05–4.17e-05 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | float64-array | Rescan on expiry | 98.8× · algorithm-choice<br>0.00383–0.00415 / 3.91e-05–4.17e-05 | 97× · algorithm-choice<br>0.00388–0.0044 / 4.17e-05–4.17e-05    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | array         | Rescan on expiry | 115× · algorithm-choice<br>0.0125–0.0129 / 0.000107–0.000109    | 126× · algorithm-choice<br>0.0134–0.0156 / 0.000109–0.000112    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | float64-array | Rescan on expiry | 125× · algorithm-choice<br>0.0135–0.0137 / 0.000107–0.000109    | 134× · algorithm-choice<br>0.0141–0.0161 / 0.000109–0.000112    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| increasing (w=8)        | minimum  | array         | Rescan on expiry | 56.9× · invalid<br>0.00122–0.00219 / 2.34e-05–2.61e-05          | 55.9× · invalid<br>0.00129–0.00147 / 2.34e-05–2.6e-05           | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=8)        | minimum  | float64-array | Rescan on expiry | 53.4× · invalid<br>0.00123–0.00284 / 2.34e-05–2.61e-05          | 55.4× · invalid<br>0.0013–0.00143 / 2.34e-05–2.6e-05            | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | array         | Rescan on expiry | 61.2× · invalid<br>0.00251–0.00362 / 4.16e-05–4.43e-05          | 68.5× · invalid<br>0.00273–0.00293 / 4.17e-05–4.43e-05          | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | float64-array | Rescan on expiry | 74.9× · invalid<br>0.00294–0.00402 / 4.16e-05–4.43e-05          | 82.8× · invalid<br>0.00323–0.00353 / 4.17e-05–4.43e-05          | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | array         | Rescan on expiry | 63.3× · invalid<br>0.00722–0.00732 / 0.000112–0.000115          | 72.7× · invalid<br>0.00802–0.0103 / 0.000115–0.00012            | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | float64-array | Rescan on expiry | 71.8× · invalid<br>0.00807–0.00846 / 0.000112–0.000115          | 84.4× · invalid<br>0.00918–0.0104 / 0.000115–0.00012            | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| decreasing (w=8)        | minimum  | array         | Rescan on expiry | 66.2× · algorithm-choice<br>0.00153–0.00162 / 2.34e-05–2.34e-05 | 67.7× · algorithm-choice<br>0.00143–0.00177 / 2.34e-05–2.47e-05 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=8)        | minimum  | float64-array | Rescan on expiry | 66.7× · algorithm-choice<br>0.00154–0.00159 / 2.34e-05–2.34e-05 | 65.8× · algorithm-choice<br>0.00143–0.00161 / 2.34e-05–2.47e-05 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | array         | Rescan on expiry | 78.6× · algorithm-choice<br>0.00303–0.00311 / 3.91e-05–3.91e-05 | 80.7× · algorithm-choice<br>0.00321–0.00358 / 3.91e-05–4.17e-05 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | float64-array | Rescan on expiry | 79.8× · algorithm-choice<br>0.00306–0.00313 / 3.91e-05–3.91e-05 | 81.7× · algorithm-choice<br>0.00331–0.00351 / 3.91e-05–4.17e-05 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | array         | Rescan on expiry | 81.9× · algorithm-choice<br>0.00879–0.00925 / 0.000109–0.000112 | 90.5× · algorithm-choice<br>0.0101–0.0105 / 0.000112–0.000117   | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | float64-array | Rescan on expiry | 84× · algorithm-choice<br>0.00909–0.00929 / 0.000109–0.000112   | 92.6× · algorithm-choice<br>0.0104–0.011 / 0.000112–0.000117    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | array         | Rescan on expiry | 64.1× · algorithm-choice<br>0.0015–0.00154 / 2.34e-05–2.34e-05  | 67.8× · algorithm-choice<br>0.00156–0.00165 / 2.34e-05–2.61e-05 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | float64-array | Rescan on expiry | 64.6× · algorithm-choice<br>0.00151–0.00153 / 2.34e-05–2.34e-05 | 68.7× · algorithm-choice<br>0.00159–0.00168 / 2.34e-05–2.61e-05 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | array         | Rescan on expiry | 88.7× · algorithm-choice<br>0.00339–0.00366 / 3.91e-05–3.91e-05 | 102× · algorithm-choice<br>0.00372–0.00414 / 3.91e-05–3.91e-05  | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | float64-array | Rescan on expiry | 93× · algorithm-choice<br>0.00354–0.00377 / 3.91e-05–3.91e-05   | 100× · algorithm-choice<br>0.00383–0.00415 / 3.91e-05–3.91e-05  | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | array         | Rescan on expiry | 101× · algorithm-choice<br>0.0112–0.0114 / 0.000112–0.000116    | 107× · algorithm-choice<br>0.0123–0.0126 / 0.000115–0.00012     | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | float64-array | Rescan on expiry | 112× · algorithm-choice<br>0.0123–0.013 / 0.000112–0.000116     | 117× · algorithm-choice<br>0.0133–0.0139 / 0.000115–0.00012     | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |

#### sliding-window-median

| Fixture                  | Workload | Knotkit | Baseline                | Run 1 ratio and ranges (ms)                                     | Run 2 ratio and ranges (ms)                                      | Published verdict | Nearest `notFor`                                                                                 |
| ------------------------ | -------- | ------- | ----------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------ |
| random (w=8)             | median   | fenwick | Maintained sorted array | 4.52× · algorithm-choice<br>0.00137–0.00155 / 0.000219–0.000492 | 4.17× · algorithm-choice<br>0.000958–0.00172 / 0.000225–0.000428 | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=8)             | median   | flat    | Maintained sorted array | 5.58× · algorithm-choice<br>0.00176–0.00199 / 0.000219–0.000492 | 5.57× · algorithm-choice<br>0.00159–0.00211 / 0.000225–0.000428  | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=32)            | median   | fenwick | Maintained sorted array | 1.49× · algorithm-choice<br>0.00133–0.00183 / 0.00109–0.00119   | 1.21× · algorithm-choice<br>0.00129–0.00163 / 0.0011–0.00124     | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=32)            | median   | flat    | Maintained sorted array | 2× · algorithm-choice<br>0.00192–0.00243 / 0.00109–0.00119      | 1.8× · algorithm-choice<br>0.00183–0.0022 / 0.0011–0.00124       | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=128)           | median   | fenwick | Maintained sorted array | 0.575× · algorithm-choice<br>0.00366–0.00403 / 0.00664–0.00685  | 0.539× · algorithm-choice<br>0.00364–0.00432 / 0.00691–0.00821   | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=128)           | median   | flat    | Maintained sorted array | 0.516× · algorithm-choice<br>0.00336–0.0038 / 0.00664–0.00685   | 0.492× · algorithm-choice<br>0.00331–0.00456 / 0.00691–0.00821   | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=1024)          | median   | fenwick | Maintained sorted array | 0.296× · algorithm-choice<br>0.0289–0.0301 / 0.0969–0.099       | 0.289× · algorithm-choice<br>0.0283–0.0314 / 0.0992–0.106        | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=1024)          | median   | flat    | Maintained sorted array | 0.193× · algorithm-choice<br>0.0188–0.0195 / 0.0969–0.099       | 0.188× · algorithm-choice<br>0.0185–0.0201 / 0.0992–0.106        | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=4096)          | median   | fenwick | Maintained sorted array | 0.246× · algorithm-choice<br>0.118–0.121 / 0.484–0.499          | 0.235× · algorithm-choice<br>0.119–0.123 / 0.504–0.515           | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=4096)          | median   | flat    | Maintained sorted array | 0.152× · algorithm-choice<br>0.0733–0.075 / 0.484–0.499         | 0.142× · algorithm-choice<br>0.0705–0.0732 / 0.504–0.515         | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=8)    | median   | fenwick | Maintained sorted array | 2.28× · algorithm-choice<br>0.000474–0.00161 / 0.000207–0.00025 | 2.34× · algorithm-choice<br>0.000479–0.00161 / 0.00021–0.000254  | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=8)    | median   | flat    | Maintained sorted array | 2.16× · algorithm-choice<br>0.000451–0.00112 / 0.000207–0.00025 | 2.18× · algorithm-choice<br>0.00046–0.00106 / 0.00021–0.000254   | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=32)   | median   | fenwick | Maintained sorted array | 0.948× · algorithm-choice<br>0.000983–0.00103 / 0.00104–0.00106 | 0.908× · algorithm-choice<br>0.000984–0.00108 / 0.00108–0.00112  | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=32)   | median   | flat    | Maintained sorted array | 0.84× · algorithm-choice<br>0.000865–0.000889 / 0.00104–0.00106 | 0.791× · algorithm-choice<br>0.000861–0.000901 / 0.00108–0.00112 | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=128)  | median   | fenwick | Maintained sorted array | 0.566× · algorithm-choice<br>0.00317–0.00327 / 0.00556–0.00613  | 0.542× · algorithm-choice<br>0.00316–0.00333 / 0.00568–0.00612   | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=128)  | median   | flat    | Maintained sorted array | 0.445× · algorithm-choice<br>0.00251–0.00252 / 0.00556–0.00613  | 0.426× · algorithm-choice<br>0.00247–0.00251 / 0.00568–0.00612   | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=1024) | median   | fenwick | Maintained sorted array | 0.395× · algorithm-choice<br>0.0242–0.0252 / 0.0601–0.0649      | 0.378× · algorithm-choice<br>0.0239–0.0244 / 0.0633–0.0677       | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=1024) | median   | flat    | Maintained sorted array | 0.304× · algorithm-choice<br>0.0187–0.0195 / 0.0601–0.0649      | 0.283× · algorithm-choice<br>0.0179–0.066 / 0.0633–0.0677        | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=4096) | median   | fenwick | Maintained sorted array | 0.357× · algorithm-choice<br>0.0938–0.0959 / 0.263–0.271        | 0.335× · algorithm-choice<br>0.0928–0.0949 / 0.274–0.289         | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=4096) | median   | flat    | Maintained sorted array | 0.273× · algorithm-choice<br>0.0727–0.0734 / 0.263–0.271        | 0.26× · algorithm-choice<br>0.0718–0.0737 / 0.274–0.289          | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |

### Query verdicts

#### sliding-window-minimum

| Fixture                 | Workload | Knotkit       | Baseline         | Run 1 ratio and ranges (ms)                           | Run 2 ratio and ranges (ms)                           | Published verdict | Nearest `notFor`                                                                                                                                                                                                                                                                                   |
| ----------------------- | -------- | ------------- | ---------------- | ----------------------------------------------------- | ----------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| random (w=8)            | minimum  | array         | Rescan on expiry | 16.2× · algorithm-choice<br>1.61–1.68 / 0.088–0.111   | 16.1× · algorithm-choice<br>1.71–1.83 / 0.0939–0.113  | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=8)            | minimum  | float64-array | Rescan on expiry | 17.1× · algorithm-choice<br>1.71–1.75 / 0.088–0.111   | 16.6× · algorithm-choice<br>1.8–1.84 / 0.0939–0.113   | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | array         | Rescan on expiry | 22× · algorithm-choice<br>1.59–1.65 / 0.0722–0.0764   | 23.5× · algorithm-choice<br>1.75–1.78 / 0.0739–0.0762 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | float64-array | Rescan on expiry | 23.9× · algorithm-choice<br>1.72–1.77 / 0.0722–0.0764 | 24.6× · algorithm-choice<br>1.84–1.88 / 0.0739–0.0762 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | array         | Rescan on expiry | 23.8× · algorithm-choice<br>1.59–1.62 / 0.0676–0.0677 | 25.6× · algorithm-choice<br>1.76–1.78 / 0.068–0.071   | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | float64-array | Rescan on expiry | 25.7× · algorithm-choice<br>1.73–1.74 / 0.0676–0.0677 | 26.8× · algorithm-choice<br>1.86–1.88 / 0.068–0.071   | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| increasing (w=8)        | minimum  | array         | Rescan on expiry | 6.68× · invalid<br>1.06–1.07 / 0.16–0.16              | 7.39× · invalid<br>1.18–1.2 / 0.16–0.168              | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=8)        | minimum  | float64-array | Rescan on expiry | 7.08× · invalid<br>1.13–1.13 / 0.16–0.16              | 7.62× · invalid<br>1.22–1.24 / 0.16–0.168             | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | array         | Rescan on expiry | 2.43× · invalid<br>1.06–1.06 / 0.436–0.449            | 2.71× · invalid<br>1.18–1.2 / 0.44–0.449              | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | float64-array | Rescan on expiry | 2.57× · invalid<br>1.11–1.13 / 0.436–0.449            | 2.79× · invalid<br>1.22–1.24 / 0.44–0.449             | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | array         | Rescan on expiry | 0.674× · invalid<br>1.04–1.06 / 1.56–1.59             | 0.73× · invalid<br>1.16–1.18 / 1.59–1.62              | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | float64-array | Rescan on expiry | 0.717× · invalid<br>1.1–1.13 / 1.56–1.59              | 0.75× · invalid<br>1.21–1.22 / 1.59–1.62              | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| decreasing (w=8)        | minimum  | array         | Rescan on expiry | 8.07× · algorithm-choice<br>1.18–1.21 / 0.15–0.152    | 8.94× · algorithm-choice<br>1.33–1.35 / 0.15–0.153    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=8)        | minimum  | float64-array | Rescan on expiry | 8.47× · algorithm-choice<br>1.26–1.27 / 0.15–0.152    | 9.14× · algorithm-choice<br>1.36–1.38 / 0.15–0.153    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | array         | Rescan on expiry | 8.06× · algorithm-choice<br>1.2–1.21 / 0.149–0.149    | 8.84× · algorithm-choice<br>1.32–1.35 / 0.149–0.151   | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | float64-array | Rescan on expiry | 8.46× · algorithm-choice<br>1.25–1.27 / 0.149–0.149   | 9.03× · algorithm-choice<br>1.35–1.38 / 0.149–0.151   | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | array         | Rescan on expiry | 8.06× · algorithm-choice<br>1.18–1.2 / 0.146–0.148    | 8.73× · algorithm-choice<br>1.3–1.33 / 0.149–0.154    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | float64-array | Rescan on expiry | 8.47× · algorithm-choice<br>1.24–1.26 / 0.146–0.148   | 9.02× · algorithm-choice<br>1.35–1.4 / 0.149–0.154    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | array         | Rescan on expiry | 13× · algorithm-choice<br>1.57–1.59 / 0.118–0.127     | 14.3× · algorithm-choice<br>1.71–1.76 / 0.117–0.131   | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | float64-array | Rescan on expiry | 14.1× · algorithm-choice<br>1.68–1.72 / 0.118–0.127   | 15.1× · algorithm-choice<br>1.78–1.83 / 0.117–0.131   | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | array         | Rescan on expiry | 8.32× · algorithm-choice<br>1.56–1.59 / 0.19–0.192    | 8.76× · algorithm-choice<br>1.7–1.76 / 0.191–0.203    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | float64-array | Rescan on expiry | 9× · algorithm-choice<br>1.71–1.71 / 0.19–0.192       | 9.35× · algorithm-choice<br>1.77–1.88 / 0.191–0.203   | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | array         | Rescan on expiry | 3.18× · algorithm-choice<br>1.55–1.58 / 0.484–0.495   | 3.51× · algorithm-choice<br>1.7–1.76 / 0.492–0.503    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | float64-array | Rescan on expiry | 3.43× · algorithm-choice<br>1.67–1.71 / 0.484–0.495   | 3.6× · algorithm-choice<br>1.77–1.86 / 0.492–0.503    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |

#### sliding-window-median

| Fixture                  | Workload | Knotkit | Baseline                | Run 1 ratio and ranges (ms)                           | Run 2 ratio and ranges (ms)                           | Published verdict | Nearest `notFor`                                                                                 |
| ------------------------ | -------- | ------- | ----------------------- | ----------------------------------------------------- | ----------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------ |
| random (w=8)             | median   | fenwick | Maintained sorted array | 1.33× · algorithm-choice<br>2.45–2.48 / 1.82–1.85     | 1.32× · algorithm-choice<br>2.5–2.56 / 1.88–1.95      | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=8)             | median   | flat    | Maintained sorted array | 4.54× · algorithm-choice<br>8.35–8.39 / 1.82–1.85     | 4.52× · algorithm-choice<br>8.62–9.11 / 1.88–1.95     | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=32)            | median   | fenwick | Maintained sorted array | 0.866× · algorithm-choice<br>2.36–2.39 / 2.74–2.75    | 0.844× · algorithm-choice<br>2.41–2.48 / 2.82–2.94    | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=32)            | median   | flat    | Maintained sorted array | 3.28× · algorithm-choice<br>9.01–9.1 / 2.74–2.75      | 3.26× · algorithm-choice<br>9.35–9.47 / 2.82–2.94     | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=128)           | median   | fenwick | Maintained sorted array | 0.594× · algorithm-choice<br>2.29–2.33 / 3.85–3.94    | 0.589× · algorithm-choice<br>2.33–2.45 / 3.98–4.04    | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=128)           | median   | flat    | Maintained sorted array | 2.37× · algorithm-choice<br>9.13–9.37 / 3.85–3.94     | 2.37× · algorithm-choice<br>9.41–9.97 / 3.98–4.04     | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=1024)          | median   | fenwick | Maintained sorted array | 0.338× · algorithm-choice<br>2.11–2.2 / 6.17–6.38     | 0.331× · algorithm-choice<br>2.14–2.2 / 6.51–6.64     | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=1024)          | median   | flat    | Maintained sorted array | 1.39× · algorithm-choice<br>8.68–8.92 / 6.17–6.38     | 1.38× · algorithm-choice<br>8.99–9.21 / 6.51–6.64     | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=4096)          | median   | fenwick | Maintained sorted array | 0.162× · algorithm-choice<br>1.62–1.68 / 9.89–10.1    | 0.159× · algorithm-choice<br>1.63–1.7 / 10.3–12       | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=4096)          | median   | flat    | Maintained sorted array | 0.697× · algorithm-choice<br>6.97–7.16 / 9.89–10.1    | 0.708× · algorithm-choice<br>7.28–7.53 / 10.3–12      | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=8)    | median   | fenwick | Maintained sorted array | 0.759× · algorithm-choice<br>1.26–1.27 / 1.65–1.75    | 0.721× · algorithm-choice<br>1.25–1.31 / 1.71–1.78    | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=8)    | median   | flat    | Maintained sorted array | 0.585× · algorithm-choice<br>0.976–1.02 / 1.65–1.75   | 0.556× · algorithm-choice<br>0.964–0.988 / 1.71–1.78  | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=32)   | median   | fenwick | Maintained sorted array | 0.537× · algorithm-choice<br>1.25–1.28 / 2.32–2.36    | 0.508× · algorithm-choice<br>1.24–1.26 / 2.42–2.53    | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=32)   | median   | flat    | Maintained sorted array | 0.403× · algorithm-choice<br>0.936–0.952 / 2.32–2.36  | 0.386× · algorithm-choice<br>0.928–0.992 / 2.42–2.53  | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=128)  | median   | fenwick | Maintained sorted array | 0.389× · algorithm-choice<br>1.23–1.33 / 3.18–3.26    | 0.373× · algorithm-choice<br>1.22–1.28 / 3.31–3.39    | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=128)  | median   | flat    | Maintained sorted array | 0.292× · algorithm-choice<br>0.92–0.952 / 3.18–3.26   | 0.281× · algorithm-choice<br>0.916–0.985 / 3.31–3.39  | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=1024) | median   | fenwick | Maintained sorted array | 0.22× · algorithm-choice<br>1.15–1.28 / 5.18–5.67     | 0.214× · algorithm-choice<br>1.16–1.22 / 5.4–5.56     | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=1024) | median   | flat    | Maintained sorted array | 0.167× · algorithm-choice<br>0.869–0.91 / 5.18–5.67   | 0.163× · algorithm-choice<br>0.857–0.916 / 5.4–5.56   | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=4096) | median   | fenwick | Maintained sorted array | 0.106× · algorithm-choice<br>0.927–0.977 / 8.65–8.86  | 0.103× · algorithm-choice<br>0.91–0.938 / 9.01–9.18   | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=4096) | median   | flat    | Maintained sorted array | 0.0799× · algorithm-choice<br>0.698–0.723 / 8.65–8.86 | 0.0767× · algorithm-choice<br>0.691–0.748 / 9.01–9.18 | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |

## Boundaries and verdict rules

Node runs native ESM and resolves public Knotkit subpaths with the `@knotkit/source` condition. TypeScript transpilation
runs at module load. This avoids the export getters added by the Vite module runner.
[Vitest benchmark guidance](https://vitest.dev/guide/benchmarking#module-runner-overhead)

1. Every pair uses the same caller-side emit closure or comparator. Intrinsic library work such as graph normalization,
   reverse adjacency, or priority-queue tuple creation remains in its own timer.
2. Road builds a graph from parsed columns, then runs one Dijkstra search per query sample. One-source checks all
   distances. To-target checks the target cost and verifies the recovered path endpoints before timing.
3. Each build sample times 16 independent builds. Window builds use the pre-sliced first full window, so median
   validates only that prefix in the build sample. Query scans start timing at the first emit and continue over the same
   state on the full input. Sort-each-window serves as a median oracle on the narrow widths. Rule 6 excludes it from
   scoring because it copies each window before sorting. Wide widths retain the existing exclusion.
4. MST builds seed an eager heap or singleton sets from the shared parsed graph. Vitest prepares a fresh structure
   before each query sample. Both sides run the same Prim or Kruskal solver, including Kruskal's edge sort and tree
   orientation. The old naive Kruskal row stays outside the tax comparison and retains its vertex limit.
5. Fixtures and query inputs are prepared once and shared. Build and query checksums or complete answers must match
   before timing. A failed assertion aborts the capture. All rows in each comparison have an equal fixed iteration and
   warmup budget, and measured counts are checked against that budget.
6. The scalar-sketch protocol supplies the 10% materiality floor and 35% repeatability bound. A directional result
   requires disjoint retained ranges, median separation above the floor, and a relative range width within the
   repeatability bound on each side within a run. The published verdict also requires agreement between the two runs and
   a ratio change within the bound. A disagreement or a larger change is unstable. A Rule 7 exclusion stays invalid.
7. Each row checks the nearest capability `notFor` entry. A matching entry makes both phases invalid. Road-network and
   median register the baseline first. Minimum and MST register it last. Each panel runs in its own worker process.

## Wall time

| Panel                  |    Run 1 |    Run 2 |
| ---------------------- | -------: | -------: |
| road-network           |  66.17 s |  68.38 s |
| sliding-window-minimum |   6.38 s |   7.01 s |
| sliding-window-median  |  28.34 s |  30.44 s |
| mst                    | 276.85 s | 311.20 s |

Across 246 phase comparisons, the largest relative ratio change was 26.1%. 10 single-run verdicts differed and 0 ratios
exceeded 35%. These diagnostics include algorithm-choice and capability-excluded measurements. Any unstable tax build
has insufficient repeatability under this batching protocol and needs a different protocol.

## Baseline source

### Packed rows and Dijkstra

[`problems/road-network/src/baseline-dijkstra.ts`, lines 1–254](../../../../../problems/road-network/src/baseline-dijkstra.ts#L1-L254)

````ts
import { assertNetworkVertex } from './internal/validation'
import type { RoadNetwork } from './road-network'

/**
 * A directed weighted graph in compressed sparse rows, built by {@link baselineGraph}.
 *
 * Row `vertex` is `targets[offsets[vertex] … offsets[vertex + 1] - 1]`, with
 * matching entries in {@link weights}. Repeated edges stay as separate entries
 * in file order, as they do in the network they came from.
 */
export interface BaselineGraph {
  /** Vertices are `0..vertexCount - 1`, the isolated vertex `0` included. */
  readonly vertexCount: number
  /** Row starts, length `vertexCount + 1`, non-decreasing, ending at the edge count. */
  readonly offsets: Int32Array
  /** Each row's neighbours, in file order. */
  readonly targets: Int32Array
  /** Each row's weights, aligned with {@link targets}. */
  readonly weights: Float64Array
}

/** Where a {@link baselineDijkstra} search starts, and where it may stop. */
export interface BaselineDijkstraOptions {
  /** Start vertices, all at distance `0`. */
  readonly sources: Iterable<number>
  /** Stop once this vertex's distance is final. Only vertices settled by then keep a distance. */
  readonly target?: number
}

/** The baseline's answer, in the same shape `knotkit/graph`'s `dijkstra` returns. */
export interface BaselineDijkstraResult {
  /** The least total weight from the nearest source, or `Infinity` when unreached. */
  readonly distance: Float64Array
  /** The vertex each one was reached from, or `-1` for a source and for an unreached vertex. */
  readonly parent: Int32Array
}

/**
 * Turn a network's edge columns into rows, so a search can be timed without
 * paying for the conversion.
 *
 * Trusts the columns: every source is an in-range vertex, because
 * {@link parseRoadNetwork} rejected anything else. A hand-built network with an
 * out-of-range label would silently lose that edge instead of failing, and the
 * baseline is meant to be the smallest thing that can produce a distance, not a
 * second validator.
 *
 * Two counting passes: the first counts outgoing edges into the slot after
 * each vertex, the second fills each row in file order. Counting one slot high
 * is what lets the prefix sum leave `offsets[vertex]` as that vertex's row
 * start. `O(n + m)` time and `O(n + m)` memory.
 */
export function baselineGraph(network: RoadNetwork): BaselineGraph {
  const { vertexCount, sources, targets, weights } = network
  const edgeCount = sources.length
  const offsets = new Int32Array(vertexCount + 1)

  for (let edge = 0; edge < edgeCount; edge += 1) {
    offsets[sources[edge] + 1] += 1
  }

  for (let vertex = 1; vertex <= vertexCount; vertex += 1) {
    offsets[vertex] += offsets[vertex - 1]
  }

  const cursor = offsets.slice(0, vertexCount)
  const rows = new Int32Array(edgeCount)
  const rowWeights = new Float64Array(edgeCount)

  for (let edge = 0; edge < edgeCount; edge += 1) {
    const slot = cursor[sources[edge]]
    rows[slot] = targets[edge]
    rowWeights[slot] = weights[edge]
    cursor[sources[edge]] = slot + 1
  }

  return Object.freeze({ vertexCount, offsets, targets: rows, weights: rowWeights })
}

/**
 * Dijkstra over a compiled baseline graph, with a binary heap and a
 * decrease-key position table, as the measurement floor for `knotkit/graph`.
 *
 * It shares no algorithm code with the package: the rows, the heap, and the
 * result arrays are local, and {@link baselineGraph} is its own builder. It reads
 * the package's vertex guard for its two arguments, which is input validation
 * rather than search. The benchmark's search rows and the conformance suite
 * both compare against it, so a reader who distrusts the package has something
 * to read instead.
 *
 * Distances match `dijkstra` on every query, and they are exact while every
 * path sum stays within `Number.MAX_SAFE_INTEGER`. Both vendored networks are
 * far inside that bound: New York's longest edge times its vertex count is
 * under `10 ** 10`. A parsed network can still exceed it, since the parser
 * bounds each weight rather than each sum, and past it a sum rounds to the
 * nearest double. Parents need not match:
 * two vertices at equal distance pop from two different heaps in a different
 * order, so a tie can leave either of them as the other's parent. The layout
 * sweep compares parents between `knotkit/graph` layouts, where the package
 * guarantees them, and compares distances against this baseline.
 *
 * `O((n + m) log n)` time, `O(n)` extra memory.
 *
 * @throws {RoadNetworkInvalidInputError} With code `INVALID_VERTEX` when a
 * source or the target is outside the graph.
 *
 * @example
 * ```ts
 * const rows = baselineGraph(network)
 * baselineDijkstra(rows, { sources: [2], target: 3 }).distance[3]
 * ```
 */
export function baselineDijkstra(graph: BaselineGraph, options: BaselineDijkstraOptions): BaselineDijkstraResult {
  const { vertexCount, offsets, targets, weights } = graph
  // Validate the caller's target before standing in `-1` for an omitted one,
  // so an explicit `-1` is rejected rather than read as "no target".
  if (options.target !== undefined) {
    assertNetworkVertex(options.target, vertexCount)
  }

  const target = options.target ?? -1

  const distance = new Float64Array(vertexCount).fill(Infinity)
  const parent = new Int32Array(vertexCount).fill(-1)
  const settled = new Uint8Array(vertexCount)

  // A binary min-heap of vertices ordered by distance, with `heapPosition`
  // holding each queued vertex's index so a shorter route moves it up instead
  // of pushing a second copy.
  const heap = new Int32Array(vertexCount)
  const heapPosition = new Int32Array(vertexCount).fill(-1)
  let heapSize = 0

  function siftUp(start: number): void {
    let index = start
    const vertex = heap[index]

    while (index > 0) {
      const above = (index - 1) >> 1
      const other = heap[above]

      if (distance[other] <= distance[vertex]) {
        break
      }

      heap[index] = other
      heapPosition[other] = index
      index = above
    }

    heap[index] = vertex
    heapPosition[vertex] = index
  }

  function siftDown(start: number): void {
    let index = start
    const vertex = heap[index]

    for (;;) {
      const left = index * 2 + 1

      if (left >= heapSize) {
        break
      }

      const right = left + 1
      const child = right < heapSize && distance[heap[right]] < distance[heap[left]] ? right : left
      const other = heap[child]

      if (distance[other] >= distance[vertex]) {
        break
      }

      heap[index] = other
      heapPosition[other] = index
      index = child
    }

    heap[index] = vertex
    heapPosition[vertex] = index
  }

  function push(vertex: number): void {
    heap[heapSize] = vertex
    heapPosition[vertex] = heapSize
    heapSize += 1
    siftUp(heapSize - 1)
  }

  function pop(): number {
    const vertex = heap[0]
    heapSize -= 1
    heapPosition[vertex] = -1

    if (heapSize > 0) {
      heap[0] = heap[heapSize]
      heapPosition[heap[0]] = 0
      siftDown(0)
    }

    return vertex
  }

  for (const source of options.sources) {
    assertNetworkVertex(source, vertexCount)
    if (distance[source] === 0) {
      continue
    }
    distance[source] = 0
    push(source)
  }

  while (heapSize > 0) {
    const vertex = pop()
    settled[vertex] = 1
    if (vertex === target) {
      break
    }

    const base = distance[vertex]
    const end = offsets[vertex + 1]

    for (let slot = offsets[vertex]; slot < end; slot += 1) {
      const neighbor = targets[slot]
      if (settled[neighbor] === 1) {
        continue
      }
      const candidate = base + weights[slot]
      if (candidate >= distance[neighbor]) {
        continue
      }
      const queued = heapPosition[neighbor] !== -1
      distance[neighbor] = candidate
      parent[neighbor] = vertex
      if (queued) {
        siftUp(heapPosition[neighbor])
      } else {
        push(neighbor)
      }
    }
  }

  if (target !== -1) {
    for (let vertex = 0; vertex < vertexCount; vertex += 1) {
      if (settled[vertex] === 1) {
        continue
      }
      distance[vertex] = Infinity
      parent[vertex] = -1
    }
  }

  return { distance, parent }
}
````

### Monotonic Int32Array ring

[`problems/sliding-window-minimum/src/monotonic-ring-minima.ts`, lines 1–38](../../../../../problems/sliding-window-minimum/src/monotonic-ring-minima.ts#L1-L38)

```ts
import type { MinimumScan } from './sliding-window-minimum'

/** Maintain the monotonic queue of candidate positions in a fixed-width Int32Array ring. */
export const monotonicRingMinima: MinimumScan = (values, width, compare, visit) => {
  if (width > values.length) {
    return
  }

  const ring = new Int32Array(width)
  let head = 0
  let tail = 0
  let size = 0
  let previous = -1
  for (let index = 0; index < values.length; index++) {
    if (size > 0 && ring[head] >>> 0 === index - width) {
      head = head + 1 === width ? 0 : head + 1
      size--
    }
    while (size > 0) {
      const back = tail === 0 ? width - 1 : tail - 1
      if (compare(values[index], values[ring[back] >>> 0]) >= 0) {
        break
      }
      tail = back
      size--
    }
    ring[tail] = index
    tail = tail + 1 === width ? 0 : tail + 1
    size++
    if (index >= width - 1) {
      const minimum = ring[head] >>> 0
      if (minimum !== previous) {
        visit(values[minimum], minimum)
        previous = minimum
      }
    }
  }
}
```

### Rescan on expiry

[`problems/sliding-window-minimum/src/sliding-window-minimum.ts`, lines 18–45](../../../../../problems/sliding-window-minimum/src/sliding-window-minimum.ts#L18-L45)

```ts
export const rescanMinima: MinimumScan = (values, width, compare, visit) => {
  if (width > values.length) {
    return
  }

  let minimum = 0
  for (let i = 1; i < width; i++) {
    if (compare(values[i], values[minimum]) < 0) {
      minimum = i
    }
  }
  visit(values[minimum], minimum)
  for (let end = width; end < values.length; end++) {
    if (minimum === end - width) {
      minimum = end - width + 1
      for (let i = minimum + 1; i <= end; i++) {
        if (compare(values[i], values[minimum]) < 0) {
          minimum = i
        }
      }
    } else if (compare(values[end], values[minimum]) < 0) {
      minimum = end
    } else {
      continue
    }
    visit(values[minimum], minimum)
  }
}
```

### Maintained sorted array

[`problems/sliding-window-median/src/sliding-window-median.ts`, lines 11–63](../../../../../problems/sliding-window-median/src/sliding-window-median.ts#L11-L63)

```ts
function ascending(a: number, b: number): number {
  return a - b
}

/** Sort a copy of each full window. O(n × width × log(width + 1)) time and O(width) auxiliary space.
 * @throws {SlidingWindowMedianInvalidInputError} With NAN_VALUE if the input contains NaN.
 */
export const sortWindowMedians: MedianScan = (values, width, visit) => {
  assertOrderedValues(values)
  const rank = Math.floor((width - 1) / 2)
  for (let end = width; end <= values.length; end++) {
    const window = values.slice(end - width, end)
    window.sort(ascending)
    visit(window[rank])
  }
}

function bound(sorted: readonly number[], value: number, afterEqual: boolean): number {
  let lo = 0
  let hi = sorted.length
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (sorted[mid] < value || (afterEqual && sorted[mid] === value)) {
      lo = mid + 1
    } else {
      hi = mid
    }
  }
  return lo
}

/** Maintain a sorted window. Each slide takes O(log(width + 1)) comparisons and moves O(width) items.
 * Uses O(width) auxiliary space.
 * @throws {SlidingWindowMedianInvalidInputError} With NAN_VALUE if the input contains NaN.
 */
export const sortedArrayMedians: MedianScan = (values, width, visit) => {
  assertOrderedValues(values)
  if (width > values.length) {
    return
  }

  const sorted = values.slice(0, width)
  sorted.sort(ascending)
  const rank = Math.floor((width - 1) / 2)
  visit(sorted[rank])
  for (let end = width; end < values.length; end++) {
    const expired = bound(sorted, values[end - width], false)
    sorted.splice(expired, 1)
    const incoming = bound(sorted, values[end], true)
    sorted.splice(incoming, 0, values[end])
    visit(sorted[rank])
  }
}
```

### Binary decrease-key heap

[`problems/mst/src/baseline-heap-union-find.ts`, lines 6–115](../../../../../problems/mst/src/baseline-heap-union-find.ts#L6-L115)

```ts
export const baselineHeap: PriorityQueueFactory = (compare, entries) => {
  const heap: [number, number][] = []
  const positions = new Map<number, number>()

  function append(key: number, vertex: number): number {
    if (positions.has(vertex)) {
      throw new HeapInvalidInputError('DUPLICATE_VALUE', 'Vertex already in the queue')
    }
    const slot = heap.length
    positions.set(vertex, slot)
    heap.push([key, vertex])
    return slot
  }

  function slotOf(vertex: number): number {
    const slot = positions.get(vertex)
    if (slot === undefined) {
      throw new HeapInvalidInputError('VALUE_NOT_FOUND', 'Vertex absent from the queue')
    }
    return slot
  }

  function swap(left: number, right: number): void {
    const entry = heap[left]
    heap[left] = heap[right]
    heap[right] = entry
    positions.set(heap[left][1], left)
    positions.set(entry[1], right)
  }

  function siftUp(slot: number): void {
    while (slot > 0) {
      const parent = (slot - 1) >> 1
      if (compare(heap[parent][0], heap[slot][0]) <= 0) {
        break
      }
      swap(slot, parent)
      slot = parent
    }
  }

  function siftDown(slot: number): void {
    for (let child = 2 * slot + 1; child < heap.length; child = 2 * slot + 1) {
      if (child + 1 < heap.length && compare(heap[child + 1][0], heap[child][0]) < 0) {
        child++
      }
      if (compare(heap[slot][0], heap[child][0]) <= 0) {
        break
      }
      swap(slot, child)
      slot = child
    }
  }

  function root(): readonly [number, number] {
    if (heap.length === 0) {
      throw new HeapInvalidInputError('EMPTY', 'Priority queue is empty')
    }
    return heap[0]
  }

  function popEntry(): readonly [number, number] {
    const first = root()
    const last = heap.pop()!
    positions.delete(first[1])
    if (heap.length > 0) {
      heap[0] = last
      positions.set(last[1], 0)
      siftDown(0)
    }
    return first
  }

  for (const [key, vertex] of entries ?? []) {
    append(key, vertex)
  }
  for (let slot = (heap.length >> 1) - 1; slot >= 0; slot--) {
    siftDown(slot)
  }

  return {
    kind: 'binary-priority-queue-min',
    get size() {
      return heap.length
    },
    has: (vertex) => positions.has(vertex),
    keyOf: (vertex) => heap[slotOf(vertex)][0],
    peek: () => root()[1],
    peekEntry: () => {
      const [key, vertex] = root()
      return [key, vertex]
    },
    push: (key, vertex) => {
      siftUp(append(key, vertex))
    },
    updateKey: (key, vertex) => {
      const slot = slotOf(vertex)
      const entry = heap[slot]
      const direction = compare(key, entry[0])
      entry[0] = key
      if (direction < 0) {
        siftUp(slot)
      } else if (direction > 0) {
        siftDown(slot)
      }
    },
    pop: () => popEntry()[1],
    popEntry,
  }
}
```

### Dense union-find

[`problems/mst/src/baseline-heap-union-find.ts`, lines 117–188](../../../../../problems/mst/src/baseline-heap-union-find.ts#L117-L188)

```ts
/** Dense union-find with union by size and path compression by halving. */
export function baselineUnionFind(size: number): DisjointSet<number> {
  if (!Number.isSafeInteger(size) || size < 0 || size > 0x7fffffff) {
    throw new DisjointSetInvalidInputError('SIZE_OUT_OF_RANGE', 'Invalid dense disjoint-set size')
  }
  const parent = new Int32Array(size)
  const sizes = new Int32Array(size).fill(1)
  let setCount = size
  for (let id = 0; id < size; id++) {
    parent[id] = id
  }

  const has = (id: number): boolean => Number.isSafeInteger(id) && id >= 0 && id < size

  function find(id: number): number {
    if (!has(id)) {
      throw new DisjointSetInvalidInputError('ELEMENT_NOT_FOUND', 'Vertex absent from the disjoint set')
    }
    while (id !== parent[id]) {
      parent[id] = parent[parent[id]]
      id = parent[id]
    }
    return id
  }

  function* elements(): IterableIterator<number> {
    for (let id = 0; id < size; id++) {
      yield id
    }
  }

  return {
    kind: 'indexed',
    size,
    get setCount() {
      return setCount
    },
    has,
    find,
    elements,
    areConnected: (left, right) => find(left) === find(right),
    sets: () => {
      const groups = new Map<number, number[]>()
      for (const id of elements()) {
        const root = find(id)
        const members = groups.get(root)
        if (members === undefined) {
          groups.set(root, [id])
        } else {
          members.push(id)
        }
      }
      return groups
    },
    unite: (left, right) => {
      let a = find(left)
      let b = find(right)
      if (a === b) {
        return false
      }
      if (sizes[a] < sizes[b]) {
        const smaller = a
        a = b
        b = smaller
      }
      parent[b] = a
      sizes[a] += sizes[b]
      setCount--
      return true
    },
  }
}
```

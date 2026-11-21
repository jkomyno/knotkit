# Knotkit interface tax

Measured on Node.js 26.13.1 (V8 14.6.202.34-node.40), Apple M1 Pro · arm64, 10 logical cores. Source revision
`c650c8ca40302bd622f5a477b9bdd16625da0376`, dirty working tree.

Build tax evidence at these sizes failed to reproduce in 10 cells, and query tax evidence held except in 6 cells. The
report marks those cells unstable and publishes directional claims only when both runs agree within the ratio bound.

Ratios divide Knotkit's median by the baseline median. Measurements show the Knotkit and baseline min–max p50 ranges in
milliseconds per invocation. Each cell retains both run summaries in `runs` after pairing. Raw p50 batches are stored
locally with SHA-256 digests. The top-level cell verdict mirrors the combined query verdict. [Cell data](./cells.json)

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
| Superseded single-invocation pilot             |                        42 |                95 |
| Batched builds admitted by the algorithm audit |                        39 |                67 |
| Overlapping comparisons, single invocation     |                        32 |                43 |
| Overlapping comparisons, batched               |                        22 |                43 |

The audit, minimum baseline and MST factory surface also changed between pilots. The counts describe the two protocols.
[Superseded pilot](../ee2b95661328/report.md)

## Interface tax

### Build verdicts

#### sliding-window-minimum

| Fixture                 | Workload | Knotkit       | Baseline                  | Run 1 ratio and ranges (ms)                            | Run 2 ratio and ranges (ms)                            | Published verdict                                                                                                             | Nearest `notFor`                                                                                                                                                                                                                                                                                   |
| ----------------------- | -------- | ------------- | ------------------------- | ------------------------------------------------------ | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| random (w=8)            | minimum  | array         | Monotonic Int32Array ring | 19× · slower<br>0.00172–0.00238 / 0.000102–0.000117    | 18.6× · indist.<br>0.00155–0.0024 / 9.9e-05–0.000129   | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable.                                                            | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=8)            | minimum  | float64-array | Monotonic Int32Array ring | 17.4× · slower<br>0.0018–0.00201 / 0.000102–0.000117   | 17.5× · slower<br>0.00159–0.00184 / 9.9e-05–0.000129   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | array         | Monotonic Int32Array ring | 13.4× · slower<br>0.0037–0.00411 / 0.000286–0.000339   | 12.5× · slower<br>0.00368–0.00381 / 0.000296–0.000354  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | float64-array | Monotonic Int32Array ring | 13.5× · slower<br>0.00377–0.00409 / 0.000286–0.000339  | 12.8× · slower<br>0.00363–0.00387 / 0.000296–0.000354  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | array         | Monotonic Int32Array ring | 14.4× · slower<br>0.0133–0.014 / 0.000902–0.00109      | 14.4× · slower<br>0.0129–0.0131 / 0.000845–0.00101     | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | float64-array | Monotonic Int32Array ring | 15.3× · slower<br>0.0142–0.0159 / 0.000902–0.00109     | 15× · slower<br>0.013–0.0138 / 0.000845–0.00101        | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| increasing (w=8)        | minimum  | array         | Monotonic Int32Array ring | 14.9× · invalid<br>0.0013–0.00137 / 8.59e-05–8.98e-05  | 14.6× · invalid<br>0.00124–0.00129 / 8.59e-05–9.11e-05 | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=8)        | minimum  | float64-array | Monotonic Int32Array ring | 14.7× · invalid<br>0.00128–0.00136 / 8.59e-05–8.98e-05 | 14.5× · invalid<br>0.00122–0.00128 / 8.59e-05–9.11e-05 | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | array         | Monotonic Int32Array ring | 9.46× · invalid<br>0.00267–0.00286 / 0.000283–0.000309 | 8.81× · invalid<br>0.0025–0.0039 / 0.000286–0.000314   | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | float64-array | Monotonic Int32Array ring | 11.3× · invalid<br>0.00321–0.00336 / 0.000283–0.000309 | 10.5× · invalid<br>0.00297–0.00428 / 0.000286–0.000314 | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | array         | Monotonic Int32Array ring | 9.72× · invalid<br>0.00782–0.00991 / 0.000775–0.000915 | 8.96× · invalid<br>0.00722–0.00774 / 0.000807–0.000846 | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | float64-array | Monotonic Int32Array ring | 10.8× · invalid<br>0.0089–0.0108 / 0.000775–0.000915   | 10.4× · invalid<br>0.00836–0.00879 / 0.000807–0.000846 | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| decreasing (w=8)        | minimum  | array         | Monotonic Int32Array ring | 21× · slower<br>0.00143–0.00164 / 7.29e-05–7.55e-05    | 21.1× · slower<br>0.00148–0.00166 / 7.29e-05–7.81e-05  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=8)        | minimum  | float64-array | Monotonic Int32Array ring | 21.7× · slower<br>0.00139–0.00163 / 7.29e-05–7.55e-05  | 20.8× · slower<br>0.00148–0.00158 / 7.29e-05–7.81e-05  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | array         | Monotonic Int32Array ring | 11.3× · slower<br>0.00314–0.00347 / 0.000292–0.000365  | 10.1× · slower<br>0.00307–0.00311 / 0.000294–0.000357  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | float64-array | Monotonic Int32Array ring | 11.3× · slower<br>0.00316–0.00336 / 0.000292–0.000365  | 10.3× · slower<br>0.00311–0.00316 / 0.000294–0.000357  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | array         | Monotonic Int32Array ring | 12.1× · slower<br>0.01–0.0103 / 0.000812–0.000986      | 10.7× · slower<br>0.0088–0.00894 / 0.000816–0.000892   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | float64-array | Monotonic Int32Array ring | 12.3× · slower<br>0.0102–0.0104 / 0.000812–0.000986    | 11.1× · slower<br>0.00908–0.00928 / 0.000816–0.000892  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | array         | Monotonic Int32Array ring | 20.1× · slower<br>0.00156–0.00159 / 7.55e-05–8.07e-05  | 20× · slower<br>0.0015–0.00167 / 7.55e-05–7.81e-05     | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | float64-array | Monotonic Int32Array ring | 20.3× · slower<br>0.00156–0.00161 / 7.55e-05–8.07e-05  | 19.8× · slower<br>0.00149–0.00165 / 7.55e-05–7.81e-05  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | array         | Monotonic Int32Array ring | 12.2× · slower<br>0.00364–0.00393 / 0.000305–0.000337  | 11.3× · slower<br>0.00344–0.00388 / 0.000297–0.000329  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | float64-array | Monotonic Int32Array ring | 12.4× · slower<br>0.0038–0.00399 / 0.000305–0.000337   | 11.8× · slower<br>0.00357–0.00391 / 0.000297–0.000329  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | array         | Monotonic Int32Array ring | 13.8× · slower<br>0.0122–0.0127 / 0.000852–0.000922    | 12.7× · slower<br>0.0117–0.0121 / 0.000871–0.000956    | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | float64-array | Monotonic Int32Array ring | 15.3× · slower<br>0.0133–0.0139 / 0.000852–0.000922    | 13.6× · slower<br>0.0124–0.0131 / 0.000871–0.000956    | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |

#### sliding-window-median

| Fixture                  | Workload | Knotkit           | Baseline                | Run 1 ratio and ranges (ms)                           | Run 2 ratio and ranges (ms)                            | Published verdict                                                  | Nearest `notFor`                                                                                            |
| ------------------------ | -------- | ----------------- | ----------------------- | ----------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| random (w=8)             | median   | indexed-skip-list | Maintained sorted array | 10.3× · indist.<br>0.00158–0.0037 / 0.000216–0.000392 | 8.32× · indist.<br>0.00153–0.00309 / 0.000225–0.000437 | indist.                                                            | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=32)            | median   | indexed-skip-list | Maintained sorted array | 3.67× · indist.<br>0.00412–0.0102 / 0.0011–0.0012     | 3.73× · indist.<br>0.00428–0.0113 / 0.00113–0.00118    | indist.                                                            | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=128)           | median   | indexed-skip-list | Maintained sorted array | 3.43× · slower<br>0.0224–0.0296 / 0.00671–0.0071      | 3.25× · slower<br>0.0229–0.0281 / 0.00672–0.00729      | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=1024)          | median   | indexed-skip-list | Maintained sorted array | 3.62× · indist.<br>0.368–0.813 / 0.101–0.104          | 3.57× · slower<br>0.321–0.381 / 0.0995–0.101           | unstable<br>Run 1 was indistinguishable. Run 2 was knotkit-slower. | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=4096)          | median   | indexed-skip-list | Maintained sorted array | 3.46× · slower<br>1.71–1.81 / 0.511–0.522             | 3.35× · slower<br>1.66–1.7 / 0.499–0.517               | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=8)         | median   | indexed-skip-list | Maintained sorted array | 8.88× · slower<br>0.00122–0.00133 / 0.000141–0.000147 | 9.46× · slower<br>0.00123–0.00136 / 0.000138–0.000143  | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=32)        | median   | indexed-skip-list | Maintained sorted array | 11.3× · indist.<br>0.00434–0.0135 / 0.000391–0.000448 | 10.6× · slower<br>0.00407–0.00418 / 0.000387–0.000388  | unstable<br>Run 1 was indistinguishable. Run 2 was knotkit-slower. | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=128)       | median   | indexed-skip-list | Maintained sorted array | 15.2× · slower<br>0.0208–0.0253 / 0.00139–0.00145     | 15.2× · indist.<br>0.0206–0.058 / 0.00139–0.00157      | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable. | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=1024)      | median   | indexed-skip-list | Maintained sorted array | 24.6× · slower<br>0.262–0.312 / 0.0108–0.0114         | 24.4× · slower<br>0.259–0.319 / 0.0107–0.0113          | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=4096)      | median   | indexed-skip-list | Maintained sorted array | 28.8× · slower<br>1.18–1.26 / 0.0414–0.0444           | 28.6× · slower<br>1.16–1.55 / 0.0414–0.0516            | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=8)    | median   | indexed-skip-list | Maintained sorted array | 5.75× · slower<br>0.00121–0.00141 / 0.000215–0.000224 | 5.49× · slower<br>0.00117–0.00131 / 0.00021–0.000221   | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=32)   | median   | indexed-skip-list | Maintained sorted array | 4.15× · indist.<br>0.00411–0.0104 / 0.00109–0.00112   | 4.01× · indist.<br>0.00437–0.0129 / 0.00113–0.00311    | indist.                                                            | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=128)  | median   | indexed-skip-list | Maintained sorted array | 3.78× · slower<br>0.022–0.0294 / 0.00575–0.00623      | 3.73× · slower<br>0.0222–0.0238 / 0.00576–0.00623      | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=1024) | median   | indexed-skip-list | Maintained sorted array | 5.39× · slower<br>0.327–0.339 / 0.0614–0.0624         | 5.47× · slower<br>0.335–0.35 / 0.061–0.064             | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=4096) | median   | indexed-skip-list | Maintained sorted array | 4.93× · slower<br>1.33–1.4 / 0.27–0.275               | 4.99× · slower<br>1.27–1.37 / 0.268–0.275              | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |

#### mst

| Fixture                    | Workload | Knotkit          | Baseline                 | Run 1 ratio and ranges (ms)                           | Run 2 ratio and ranges (ms)                           | Published verdict                                                  | Nearest `notFor`                                                                                                  |
| -------------------------- | -------- | ---------------- | ------------------------ | ----------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| input_random_33_1000.txt   | prim     | binary           | Binary decrease-key heap | 1.02× · indist.<br>0.0852–0.0898 / 0.0833–0.0871      | 1.03× · indist.<br>0.0844–0.0934 / 0.0825–0.0846      | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | k=2              | Binary decrease-key heap | 1.06× · indist.<br>0.0878–0.0936 / 0.0833–0.0871      | 1.06× · indist.<br>0.0863–0.0918 / 0.0825–0.0846      | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | k=4              | Binary decrease-key heap | 1.05× · indist.<br>0.0864–0.0922 / 0.0833–0.0871      | 1.05× · indist.<br>0.0852–0.0943 / 0.0825–0.0846      | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | k=8              | Binary decrease-key heap | 1.03× · indist.<br>0.0847–0.0874 / 0.0833–0.0871      | 1.03× · indist.<br>0.0851–0.0918 / 0.0825–0.0846      | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | kruskal  | indexed          | Dense union-find         | 0.824× · indist.<br>0.00144–0.00213 / 0.00192–0.00241 | 0.828× · indist.<br>0.00151–0.00217 / 0.00148–0.00241 | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_33_1000.txt   | kruskal  | object           | Dense union-find         | 34.2× · slower<br>0.0654–0.0718 / 0.00192–0.00241     | 33.6× · indist.<br>0.0653–0.0667 / 0.00148–0.00241    | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable. | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_33_1000.txt   | kruskal  | struct-of-arrays | Dense union-find         | 35.9× · slower<br>0.067–0.077 / 0.00192–0.00241       | 34.1× · indist.<br>0.0667–0.0685 / 0.00148–0.00241    | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable. | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_49_10000.txt  | prim     | binary           | Binary decrease-key heap | 0.847× · faster<br>1.1–1.14 / 1.3–1.33                | 0.865× · faster<br>1.09–1.12 / 1.26–1.32              | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | k=2              | Binary decrease-key heap | 0.854× · faster<br>1.11–1.15 / 1.3–1.33               | 0.87× · faster<br>1.11–1.13 / 1.26–1.32               | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | k=4              | Binary decrease-key heap | 0.849× · faster<br>1.11–1.13 / 1.3–1.33               | 0.864× · faster<br>1.11–1.13 / 1.26–1.32              | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | k=8              | Binary decrease-key heap | 0.84× · faster<br>1.1–1.12 / 1.3–1.33                 | 0.859× · faster<br>1.1–1.11 / 1.26–1.32               | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | kruskal  | indexed          | Dense union-find         | 0.725× · faster<br>0.0121–0.0127 / 0.0167–0.0173      | 0.745× · faster<br>0.0126–0.0132 / 0.017–0.0174       | faster                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_49_10000.txt  | kruskal  | object           | Dense union-find         | 56× · slower<br>0.937–0.963 / 0.0167–0.0173           | 56.4× · slower<br>0.962–0.971 / 0.017–0.0174          | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_49_10000.txt  | kruskal  | struct-of-arrays | Dense union-find         | 46.8× · slower<br>0.771–0.8 / 0.0167–0.0173           | 47.5× · slower<br>0.77–0.828 / 0.017–0.0174           | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_57_40000.txt  | prim     | binary           | Binary decrease-key heap | 0.901× · indist.<br>5.13–5.36 / 5.66–6.13             | 0.878× · faster<br>5.23–5.45 / 5.8–6.09               | unstable<br>Run 1 was indistinguishable. Run 2 was knotkit-faster. | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | k=2              | Binary decrease-key heap | 0.923× · indist.<br>5.19–5.46 / 5.66–6.13             | 0.895× · faster<br>5.28–5.58 / 5.8–6.09               | unstable<br>Run 1 was indistinguishable. Run 2 was knotkit-faster. | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | k=4              | Binary decrease-key heap | 0.921× · indist.<br>5.12–5.4 / 5.66–6.13              | 0.895× · faster<br>5.16–5.53 / 5.8–6.09               | unstable<br>Run 1 was indistinguishable. Run 2 was knotkit-faster. | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | k=8              | Binary decrease-key heap | 0.907× · indist.<br>5.13–5.27 / 5.66–6.13             | 0.883× · faster<br>5.17–5.39 / 5.8–6.09               | unstable<br>Run 1 was indistinguishable. Run 2 was knotkit-faster. | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | kruskal  | indexed          | Dense union-find         | 0.778× · faster<br>0.042–0.0435 / 0.051–0.0557        | 0.806× · faster<br>0.0407–0.0446 / 0.0505–0.0573      | faster                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_57_40000.txt  | kruskal  | object           | Dense union-find         | 79.6× · slower<br>4.28–4.48 / 0.051–0.0557            | 83.3× · slower<br>4.27–4.39 / 0.0505–0.0573           | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_57_40000.txt  | kruskal  | struct-of-arrays | Dense union-find         | 66.3× · slower<br>3.55–3.77 / 0.051–0.0557            | 66.8× · slower<br>3.43–3.57 / 0.0505–0.0573           | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_65_100000.txt | prim     | binary           | Binary decrease-key heap | 0.929× · indist.<br>15.7–16.8 / 16.9–17.8             | 0.951× · indist.<br>15.9–16.9 / 16.9–18               | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | k=2              | Binary decrease-key heap | 0.931× · indist.<br>15.8–16.9 / 16.9–17.8             | 0.958× · indist.<br>15.9–17.1 / 16.9–18               | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | k=4              | Binary decrease-key heap | 0.927× · indist.<br>15.9–16.7 / 16.9–17.8             | 0.975× · indist.<br>16–17.7 / 16.9–18                 | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | k=8              | Binary decrease-key heap | 0.933× · indist.<br>15.8–17.6 / 16.9–17.8             | 1× · indist.<br>16.2–17.7 / 16.9–18                   | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | kruskal  | indexed          | Dense union-find         | 0.762× · faster<br>0.1–0.114 / 0.134–0.138            | 0.772× · faster<br>0.0997–0.105 / 0.131–0.142         | faster                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_65_100000.txt | kruskal  | object           | Dense union-find         | 78.6× · slower<br>10.4–10.7 / 0.134–0.138             | 78.4× · slower<br>10.4–10.8 / 0.131–0.142             | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_65_100000.txt | kruskal  | struct-of-arrays | Dense union-find         | 65.1× · slower<br>8.63–8.94 / 0.134–0.138             | 64.4× · slower<br>8.52–8.79 / 0.131–0.142             | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |

### Query verdicts

#### road-network

| Fixture             | Workload   | Knotkit               | Baseline                 | Run 1 ratio and ranges (ms)               | Run 2 ratio and ranges (ms)               | Published verdict | Nearest `notFor`                                                                                 |
| ------------------- | ---------- | --------------------- | ------------------------ | ----------------------------------------- | ----------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------ |
| rome99.gr           | one-source | adjacency-list        | Packed rows and Dijkstra | 4.25× · slower<br>1.26–1.31 / 0.282–0.349 | 4.38× · slower<br>1.25–1.3 / 0.282–0.351  | slower            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| rome99.gr           | one-source | compressed-sparse-row | Packed rows and Dijkstra | 4.38× · slower<br>1.27–1.34 / 0.282–0.349 | 4.36× · slower<br>1.25–1.32 / 0.282–0.351 | slower            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| rome99.gr           | to-target  | adjacency-list        | Packed rows and Dijkstra | 4.24× · slower<br>1.17–1.2 / 0.275–0.348  | 4.22× · slower<br>1.18–1.21 / 0.279–0.319 | slower            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| rome99.gr           | to-target  | compressed-sparse-row | Packed rows and Dijkstra | 4.21× · slower<br>1.17–1.25 / 0.275–0.348 | 4.24× · slower<br>1.17–1.22 / 0.279–0.319 | slower            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | one-source | adjacency-list        | Packed rows and Dijkstra | 3.88× · slower<br>127–130 / 32.8–33.9     | 3.93× · slower<br>123–129 / 32–33.3       | slower            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | one-source | compressed-sparse-row | Packed rows and Dijkstra | 3.85× · slower<br>127–130 / 32.8–33.9     | 3.95× · slower<br>124–127 / 32–33.3       | slower            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | to-target  | adjacency-list        | Packed rows and Dijkstra | 3.6× · slower<br>44.4–45 / 12.1–13        | 3.62× · slower<br>43.8–44.3 / 11.5–12.3   | slower            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | to-target  | compressed-sparse-row | Packed rows and Dijkstra | 3.62× · slower<br>44–45 / 12.1–13         | 3.69× · slower<br>43.7–46.4 / 11.5–12.3   | slower            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |

#### sliding-window-minimum

| Fixture                 | Workload | Knotkit       | Baseline                  | Run 1 ratio and ranges (ms)                | Run 2 ratio and ranges (ms)                | Published verdict                                                                                                             | Nearest `notFor`                                                                                                                                                                                                                                                                                   |
| ----------------------- | -------- | ------------- | ------------------------- | ------------------------------------------ | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| random (w=8)            | minimum  | array         | Monotonic Int32Array ring | 7.2× · slower<br>1.69–1.71 / 0.229–0.243   | 6.85× · slower<br>1.58–1.61 / 0.229–0.239  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=8)            | minimum  | float64-array | Monotonic Int32Array ring | 7.56× · slower<br>1.78–1.79 / 0.229–0.243  | 7.26× · slower<br>1.67–1.72 / 0.229–0.239  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | array         | Monotonic Int32Array ring | 7.38× · slower<br>1.73–1.75 / 0.232–0.239  | 7.07× · slower<br>1.61–1.64 / 0.224–0.232  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | float64-array | Monotonic Int32Array ring | 7.8× · slower<br>1.82–1.85 / 0.232–0.239   | 7.4× · slower<br>1.69–1.71 / 0.224–0.232   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | array         | Monotonic Int32Array ring | 7.58× · slower<br>1.74–1.74 / 0.228–0.231  | 7.2× · slower<br>1.61–1.66 / 0.221–0.231   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | float64-array | Monotonic Int32Array ring | 7.97× · slower<br>1.82–1.84 / 0.228–0.231  | 7.52× · slower<br>1.69–1.71 / 0.221–0.231  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| increasing (w=8)        | minimum  | array         | Monotonic Int32Array ring | 7.76× · invalid<br>1.13–1.17 / 0.147–0.151 | 7.23× · invalid<br>1.06–1.07 / 0.147–0.151 | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=8)        | minimum  | float64-array | Monotonic Int32Array ring | 8.03× · invalid<br>1.18–1.22 / 0.147–0.151 | 7.66× · invalid<br>1.13–1.15 / 0.147–0.151 | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | array         | Monotonic Int32Array ring | 7.76× · invalid<br>1.13–1.15 / 0.147–0.148 | 7.22× · invalid<br>1.07–1.07 / 0.146–0.15  | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | float64-array | Monotonic Int32Array ring | 8.07× · invalid<br>1.18–1.19 / 0.147–0.148 | 7.6× · invalid<br>1.12–1.13 / 0.146–0.15   | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | array         | Monotonic Int32Array ring | 7.73× · invalid<br>1.13–1.13 / 0.146–0.148 | 7.29× · invalid<br>1.06–1.07 / 0.145–0.152 | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | float64-array | Monotonic Int32Array ring | 8.04× · invalid<br>1.18–1.18 / 0.146–0.148 | 7.7× · invalid<br>1.12–1.13 / 0.145–0.152  | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| decreasing (w=8)        | minimum  | array         | Monotonic Int32Array ring | 8.88× · slower<br>1.3–1.33 / 0.148–0.151   | 7.99× · slower<br>1.18–1.18 / 0.148–0.149  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=8)        | minimum  | float64-array | Monotonic Int32Array ring | 9.14× · slower<br>1.35–1.36 / 0.148–0.151  | 8.37× · slower<br>1.23–1.26 / 0.148–0.149  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | array         | Monotonic Int32Array ring | 8.89× · slower<br>1.31–1.38 / 0.148–0.149  | 7.89× · slower<br>1.17–1.18 / 0.145–0.149  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | float64-array | Monotonic Int32Array ring | 9.12× · slower<br>1.34–1.42 / 0.148–0.149  | 8.26× · slower<br>1.23–1.23 / 0.145–0.149  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | array         | Monotonic Int32Array ring | 8.84× · slower<br>1.3–1.3 / 0.147–0.147    | 7.88× · slower<br>1.17–1.17 / 0.147–0.149  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | float64-array | Monotonic Int32Array ring | 9.1× · slower<br>1.33–1.34 / 0.147–0.147   | 8.28× · slower<br>1.22–1.24 / 0.147–0.149  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | array         | Monotonic Int32Array ring | 6.22× · slower<br>1.66–1.69 / 0.262–0.272  | 5.89× · slower<br>1.59–1.61 / 0.27–0.273   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | float64-array | Monotonic Int32Array ring | 6.56× · slower<br>1.76–1.84 / 0.262–0.272  | 6.18× · slower<br>1.66–1.69 / 0.27–0.273   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | array         | Monotonic Int32Array ring | 6.61× · slower<br>1.68–1.7 / 0.25–0.258    | 6.29× · slower<br>1.62–1.62 / 0.253–0.265  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | float64-array | Monotonic Int32Array ring | 6.98× · slower<br>1.77–1.78 / 0.25–0.258   | 6.62× · slower<br>1.69–1.73 / 0.253–0.265  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | array         | Monotonic Int32Array ring | 6.77× · slower<br>1.68–1.69 / 0.242–0.254  | 6.58× · slower<br>1.59–1.72 / 0.247–0.256  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | float64-array | Monotonic Int32Array ring | 7.12× · slower<br>1.77–1.77 / 0.242–0.254  | 6.79× · slower<br>1.66–1.8 / 0.247–0.256   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |

#### sliding-window-median

| Fixture                  | Workload | Knotkit           | Baseline                | Run 1 ratio and ranges (ms)               | Run 2 ratio and ranges (ms)              | Published verdict                                                  | Nearest `notFor`                                                                                            |
| ------------------------ | -------- | ----------------- | ----------------------- | ----------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| random (w=8)             | median   | indexed-skip-list | Maintained sorted array | 3.57× · slower<br>6.66–7.39 / 1.87–1.94   | 3.71× · indist.<br>6.83–12.5 / 1.89–2.04 | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable. | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=32)            | median   | indexed-skip-list | Maintained sorted array | 3.04× · slower<br>8.45–8.74 / 2.79–2.84   | 3.02× · slower<br>8.28–8.75 / 2.83–2.87  | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=128)           | median   | indexed-skip-list | Maintained sorted array | 2.48× · slower<br>9.72–9.83 / 3.92–4.08   | 2.46× · slower<br>9.65–9.89 / 3.95–3.98  | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=1024)          | median   | indexed-skip-list | Maintained sorted array | 1.96× · indist.<br>12.7–20 / 6.6–6.72     | 1.89× · slower<br>12.1–13.2 / 6.35–7.62  | unstable<br>Run 1 was indistinguishable. Run 2 was knotkit-slower. | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=4096)          | median   | indexed-skip-list | Maintained sorted array | 1.29× · slower<br>13.2–14.1 / 10.1–10.6   | 1.31× · slower<br>12.7–13.7 / 10.2–10.3  | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=8)         | median   | indexed-skip-list | Maintained sorted array | 5.17× · slower<br>5.93–6.14 / 1.15–1.2    | 5.29× · slower<br>6.02–6.82 / 1.14–1.18  | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=32)        | median   | indexed-skip-list | Maintained sorted array | 4.79× · slower<br>7.45–8.66 / 1.58–1.61   | 4.64× · slower<br>6.97–8.28 / 1.54–1.58  | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=128)       | median   | indexed-skip-list | Maintained sorted array | 3.17× · slower<br>7.98–8.21 / 2.5–2.57    | 3.19× · slower<br>7.81–8.09 / 2.45–2.49  | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=1024)      | median   | indexed-skip-list | Maintained sorted array | 1.86× · slower<br>8.48–9.34 / 4.71–4.8    | 1.82× · slower<br>8.23–8.73 / 4.62–4.72  | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=4096)      | median   | indexed-skip-list | Maintained sorted array | 0.898× · faster<br>6.85–8.07 / 8.31–8.66  | 1.03× · indist.<br>8.04–10.7 / 8.45–11.7 | unstable<br>Run 1 was knotkit-faster. Run 2 was indistinguishable. | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=8)    | median   | indexed-skip-list | Maintained sorted array | 4.09× · slower<br>6.75–7.37 / 1.71–1.81   | 4.13× · indist.<br>6.72–9.04 / 1.69–2.63 | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable. | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=32)   | median   | indexed-skip-list | Maintained sorted array | 3.51× · slower<br>8.55–8.92 / 2.38–2.55   | 3.44× · slower<br>8.39–8.68 / 2.39–2.55  | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=128)  | median   | indexed-skip-list | Maintained sorted array | 2.78× · slower<br>9.02–9.3 / 3.32–3.36    | 2.81× · indist.<br>9.4–13.6 / 3.28–4.28  | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable. | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=1024) | median   | indexed-skip-list | Maintained sorted array | 1.84× · slower<br>9.65–9.83 / 5.28–5.36   | 1.84× · slower<br>9.82–10.5 / 5.3–5.67   | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=4096) | median   | indexed-skip-list | Maintained sorted array | 0.991× · indist.<br>8.29–8.94 / 8.83–9.02 | 1.05× · indist.<br>8.9–14.8 / 8.87–11.3  | indist.                                                            | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |

#### mst

| Fixture                    | Workload | Knotkit          | Baseline                 | Run 1 ratio and ranges (ms)                 | Run 2 ratio and ranges (ms)                   | Published verdict                                                  | Nearest `notFor`                                                                                                  |
| -------------------------- | -------- | ---------------- | ------------------------ | ------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| input_random_33_1000.txt   | prim     | binary           | Binary decrease-key heap | 0.796× · faster<br>0.916–0.94 / 1.14–1.18   | 0.803× · faster<br>0.907–0.957 / 1.13–1.16    | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | k=2              | Binary decrease-key heap | 0.875× · faster<br>0.996–1.04 / 1.14–1.18   | 0.876× · faster<br>0.992–1.06 / 1.13–1.16     | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | k=4              | Binary decrease-key heap | 0.736× · faster<br>0.84–0.877 / 1.14–1.18   | 0.735× · faster<br>0.827–0.865 / 1.13–1.16    | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | k=8              | Binary decrease-key heap | 0.695× · faster<br>0.809–0.827 / 1.14–1.18  | 0.706× · faster<br>0.801–0.819 / 1.13–1.16    | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | kruskal  | indexed          | Dense union-find         | 1× · indist.<br>0.213–0.241 / 0.212–0.236   | 0.993× · indist.<br>0.213–0.245 / 0.214–0.232 | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_33_1000.txt   | kruskal  | object           | Dense union-find         | 1.36× · slower<br>0.289–0.33 / 0.212–0.236  | 1.35× · slower<br>0.291–0.3 / 0.214–0.232     | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_33_1000.txt   | kruskal  | struct-of-arrays | Dense union-find         | 1.33× · slower<br>0.283–0.303 / 0.212–0.236 | 1.33× · slower<br>0.283–0.296 / 0.214–0.232   | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_49_10000.txt  | prim     | binary           | Binary decrease-key heap | 0.809× · faster<br>11.2–11.6 / 13.8–14.8    | 0.816× · faster<br>11.2–11.5 / 13.8–14        | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | k=2              | Binary decrease-key heap | 0.886× · faster<br>12.3–12.5 / 13.8–14.8    | 0.894× · faster<br>12.4–12.6 / 13.8–14        | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | k=4              | Binary decrease-key heap | 0.712× · faster<br>9.83–10.5 / 13.8–14.8    | 0.718× · faster<br>9.94–10.1 / 13.8–14        | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | k=8              | Binary decrease-key heap | 0.696× · faster<br>9.65–10.7 / 13.8–14.8    | 0.705× · faster<br>9.77–9.85 / 13.8–14        | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | kruskal  | indexed          | Dense union-find         | 0.997× · indist.<br>2.85–2.91 / 2.84–2.93   | 0.992× · indist.<br>2.81–2.85 / 2.84–2.88     | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_49_10000.txt  | kruskal  | object           | Dense union-find         | 1.32× · slower<br>3.73–3.8 / 2.84–2.93      | 1.32× · slower<br>3.77–3.8 / 2.84–2.88        | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_49_10000.txt  | kruskal  | struct-of-arrays | Dense union-find         | 1.27× · slower<br>3.57–3.62 / 2.84–2.93     | 1.26× · slower<br>3.6–3.64 / 2.84–2.88        | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_57_40000.txt  | prim     | binary           | Binary decrease-key heap | 0.864× · faster<br>73.7–75.3 / 83.6–89.8    | 0.865× · indist.<br>58.4–71 / 70.5–74.1       | unstable<br>Run 1 was knotkit-faster. Run 2 was indistinguishable. | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | k=2              | Binary decrease-key heap | 0.945× · indist.<br>79.8–82.5 / 83.6–89.8   | 0.915× · indist.<br>65.4–71.6 / 70.5–74.1     | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | k=4              | Binary decrease-key heap | 0.756× · faster<br>63.9–65.8 / 83.6–89.8    | 0.777× · faster<br>53.4–60.9 / 70.5–74.1      | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | k=8              | Binary decrease-key heap | 0.717× · faster<br>59.9–62.7 / 83.6–89.8    | 0.723× · faster<br>50.3–57.6 / 70.5–74.1      | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | kruskal  | indexed          | Dense union-find         | 0.997× · indist.<br>13–13.3 / 12.9–14.1     | 0.991× · indist.<br>13–13.4 / 13–13.2         | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_57_40000.txt  | kruskal  | object           | Dense union-find         | 1.32× · slower<br>17–17.8 / 12.9–14.1       | 1.3× · slower<br>17–18.1 / 13–13.2            | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_57_40000.txt  | kruskal  | struct-of-arrays | Dense union-find         | 1.24× · slower<br>16.1–16.3 / 12.9–14.1     | 1.24× · slower<br>16.1–16.4 / 13–13.2         | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_65_100000.txt | prim     | binary           | Binary decrease-key heap | 0.926× · indist.<br>211–230 / 237–248       | 0.945× · indist.<br>204–238 / 229–265         | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | k=2              | Binary decrease-key heap | 1.01× · indist.<br>231–250 / 237–248        | 1.02× · indist.<br>225–273 / 229–265          | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | k=4              | Binary decrease-key heap | 0.778× · faster<br>179–191 / 237–248        | 0.804× · faster<br>174–217 / 229–265          | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | k=8              | Binary decrease-key heap | 0.771× · faster<br>175–198 / 237–248        | 0.692× · faster<br>166–195 / 229–265          | faster                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | kruskal  | indexed          | Dense union-find         | 0.995× · indist.<br>34.9–35.7 / 35–35.5     | 1× · indist.<br>35.2–35.4 / 35.1–35.3         | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_65_100000.txt | kruskal  | object           | Dense union-find         | 1.58× · slower<br>53.8–57.3 / 35–35.5       | 1.53× · slower<br>52.9–55.2 / 35.1–35.3       | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_65_100000.txt | kruskal  | struct-of-arrays | Dense union-find         | 1.28× · slower<br>44.9–45.6 / 35–35.5       | 1.26× · slower<br>44.4–44.7 / 35.1–35.3       | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |

## Algorithm choice

These pairs compare different algorithms or build work. Their timings describe that choice.

### Build verdicts

#### road-network

| Fixture             | Workload   | Knotkit               | Baseline                 | Run 1 ratio and ranges (ms)                             | Run 2 ratio and ranges (ms)                             | Published verdict | Nearest `notFor`                                                                                 |
| ------------------- | ---------- | --------------------- | ------------------------ | ------------------------------------------------------- | ------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------ |
| rome99.gr           | one-source | adjacency-list        | Packed rows and Dijkstra | 7.34× · algorithm-choice<br>0.35–0.365 / 0.0485–0.0525  | 7.26× · algorithm-choice<br>0.355–0.359 / 0.0488–0.0509 | algorithm-choice  | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| rome99.gr           | one-source | compressed-sparse-row | Packed rows and Dijkstra | 4.89× · algorithm-choice<br>0.237–0.252 / 0.0485–0.0525 | 4.83× · algorithm-choice<br>0.237–0.241 / 0.0488–0.0509 | algorithm-choice  | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| rome99.gr           | to-target  | adjacency-list        | Packed rows and Dijkstra | 7.34× · algorithm-choice<br>0.35–0.365 / 0.0485–0.0525  | 7.26× · algorithm-choice<br>0.355–0.359 / 0.0488–0.0509 | algorithm-choice  | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| rome99.gr           | to-target  | compressed-sparse-row | Packed rows and Dijkstra | 4.89× · algorithm-choice<br>0.237–0.252 / 0.0485–0.0525 | 4.83× · algorithm-choice<br>0.237–0.241 / 0.0488–0.0509 | algorithm-choice  | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | one-source | adjacency-list        | Packed rows and Dijkstra | 7.46× · algorithm-choice<br>28.7–29.7 / 3.9–4.27        | 7.51× · algorithm-choice<br>28.6–29.6 / 3.77–3.88       | algorithm-choice  | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | one-source | compressed-sparse-row | Packed rows and Dijkstra | 4.97× · algorithm-choice<br>19.2–20.2 / 3.9–4.27        | 5.01× · algorithm-choice<br>18.9–19.4 / 3.77–3.88       | algorithm-choice  | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | to-target  | adjacency-list        | Packed rows and Dijkstra | 7.46× · algorithm-choice<br>28.7–29.7 / 3.9–4.27        | 7.51× · algorithm-choice<br>28.6–29.6 / 3.77–3.88       | algorithm-choice  | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | to-target  | compressed-sparse-row | Packed rows and Dijkstra | 4.97× · algorithm-choice<br>19.2–20.2 / 3.9–4.27        | 5.01× · algorithm-choice<br>18.9–19.4 / 3.77–3.88       | algorithm-choice  | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |

#### sliding-window-minimum

| Fixture                 | Workload | Knotkit       | Baseline         | Run 1 ratio and ranges (ms)                                     | Run 2 ratio and ranges (ms)                                     | Published verdict | Nearest `notFor`                                                                                                                                                                                                                                                                                   |
| ----------------------- | -------- | ------------- | ---------------- | --------------------------------------------------------------- | --------------------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| random (w=8)            | minimum  | array         | Rescan on expiry | 53.7× · algorithm-choice<br>0.00172–0.00238 / 3.64e-05–0.000268 | 51.7× · algorithm-choice<br>0.00155–0.0024 / 3.39e-05–0.000207  | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=8)            | minimum  | float64-array | Rescan on expiry | 49.1× · algorithm-choice<br>0.0018–0.00201 / 3.64e-05–0.000268  | 48.7× · algorithm-choice<br>0.00159–0.00184 / 3.39e-05–0.000207 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | array         | Rescan on expiry | 94.8× · algorithm-choice<br>0.0037–0.00411 / 4.16e-05–4.17e-05  | 89.7× · algorithm-choice<br>0.00368–0.00381 / 4.16e-05–4.3e-05  | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | float64-array | Rescan on expiry | 95.1× · algorithm-choice<br>0.00377–0.00409 / 4.16e-05–4.17e-05 | 92× · algorithm-choice<br>0.00363–0.00387 / 4.16e-05–4.3e-05    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | array         | Rescan on expiry | 124× · algorithm-choice<br>0.0133–0.014 / 0.000109–0.000112     | 116× · algorithm-choice<br>0.0129–0.0131 / 0.000109–0.000115    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | float64-array | Rescan on expiry | 132× · algorithm-choice<br>0.0142–0.0159 / 0.000109–0.000112    | 120× · algorithm-choice<br>0.013–0.0138 / 0.000109–0.000115     | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| increasing (w=8)        | minimum  | array         | Rescan on expiry | 56.3× · invalid<br>0.0013–0.00137 / 2.34e-05–2.6e-05            | 53.4× · invalid<br>0.00124–0.00129 / 2.34e-05–2.61e-05          | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=8)        | minimum  | float64-array | Rescan on expiry | 55.4× · invalid<br>0.00128–0.00136 / 2.34e-05–2.6e-05           | 53× · invalid<br>0.00122–0.00128 / 2.34e-05–2.61e-05            | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | array         | Rescan on expiry | 64.7× · invalid<br>0.00267–0.00286 / 4.16e-05–4.17e-05          | 60.8× · invalid<br>0.0025–0.0039 / 4.16e-05–4.17e-05            | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | float64-array | Rescan on expiry | 77.5× · invalid<br>0.00321–0.00336 / 4.16e-05–4.17e-05          | 72.2× · invalid<br>0.00297–0.00428 / 4.16e-05–4.17e-05          | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | array         | Rescan on expiry | 69× · invalid<br>0.00782–0.00991 / 0.000115–0.000126            | 64.1× · invalid<br>0.00722–0.00774 / 0.000112–0.00012           | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | float64-array | Rescan on expiry | 76.4× · invalid<br>0.0089–0.0108 / 0.000115–0.000126            | 74.1× · invalid<br>0.00836–0.00879 / 0.000112–0.00012           | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| decreasing (w=8)        | minimum  | array         | Rescan on expiry | 65.2× · algorithm-choice<br>0.00143–0.00164 / 2.34e-05–2.34e-05 | 66.9× · algorithm-choice<br>0.00148–0.00166 / 2.34e-05–2.34e-05 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=8)        | minimum  | float64-array | Rescan on expiry | 67.4× · algorithm-choice<br>0.00139–0.00163 / 2.34e-05–2.34e-05 | 65.9× · algorithm-choice<br>0.00148–0.00158 / 2.34e-05–2.34e-05 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | array         | Rescan on expiry | 80.5× · algorithm-choice<br>0.00314–0.00347 / 3.91e-05–4.3e-05  | 79× · algorithm-choice<br>0.00307–0.00311 / 3.91e-05–4.16e-05   | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | float64-array | Rescan on expiry | 80× · algorithm-choice<br>0.00316–0.00336 / 3.91e-05–4.3e-05    | 80.6× · algorithm-choice<br>0.00311–0.00316 / 3.91e-05–4.16e-05 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | array         | Rescan on expiry | 89.9× · algorithm-choice<br>0.01–0.0103 / 0.000112–0.000112     | 78.9× · algorithm-choice<br>0.0088–0.00894 / 0.000112–0.000115  | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | float64-array | Rescan on expiry | 91.2× · algorithm-choice<br>0.0102–0.0104 / 0.000112–0.000112   | 81.7× · algorithm-choice<br>0.00908–0.00928 / 0.000112–0.000115 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | array         | Rescan on expiry | 67.1× · algorithm-choice<br>0.00156–0.00159 / 2.34e-05–2.61e-05 | 64.3× · algorithm-choice<br>0.0015–0.00167 / 2.34e-05–2.34e-05  | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | float64-array | Rescan on expiry | 67.7× · algorithm-choice<br>0.00156–0.00161 / 2.34e-05–2.61e-05 | 63.8× · algorithm-choice<br>0.00149–0.00165 / 2.34e-05–2.34e-05 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | array         | Rescan on expiry | 97.7× · algorithm-choice<br>0.00364–0.00393 / 3.91e-05–3.91e-05 | 90.8× · algorithm-choice<br>0.00344–0.00388 / 3.91e-05–3.91e-05 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | float64-array | Rescan on expiry | 99.3× · algorithm-choice<br>0.0038–0.00399 / 3.91e-05–3.91e-05  | 94.2× · algorithm-choice<br>0.00357–0.00391 / 3.91e-05–3.91e-05 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | array         | Rescan on expiry | 107× · algorithm-choice<br>0.0122–0.0127 / 0.000112–0.000115    | 103× · algorithm-choice<br>0.0117–0.0121 / 0.000112–0.000116    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | float64-array | Rescan on expiry | 118× · algorithm-choice<br>0.0133–0.0139 / 0.000112–0.000115    | 110× · algorithm-choice<br>0.0124–0.0131 / 0.000112–0.000116    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |

#### sliding-window-median

| Fixture                  | Workload | Knotkit | Baseline                | Run 1 ratio and ranges (ms)                                       | Run 2 ratio and ranges (ms)                                      | Published verdict | Nearest `notFor`                                                                                 |
| ------------------------ | -------- | ------- | ----------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------ |
| random (w=8)             | median   | fenwick | Maintained sorted array | 4.51× · algorithm-choice<br>0.00141–0.00166 / 0.000216–0.000392   | 4.38× · algorithm-choice<br>0.00099–0.00168 / 0.000225–0.000437  | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=8)             | median   | flat    | Maintained sorted array | 5.62× · algorithm-choice<br>0.00165–0.0021 / 0.000216–0.000392    | 5.97× · algorithm-choice<br>0.00169–0.00206 / 0.000225–0.000437  | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=32)            | median   | fenwick | Maintained sorted array | 1.18× · algorithm-choice<br>0.00129–0.00189 / 0.0011–0.0012       | 1.2× · algorithm-choice<br>0.00136–0.00145 / 0.00113–0.00118     | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=32)            | median   | flat    | Maintained sorted array | 1.76× · algorithm-choice<br>0.00179–0.00227 / 0.0011–0.0012       | 1.58× · algorithm-choice<br>0.00183–0.00231 / 0.00113–0.00118    | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=128)           | median   | fenwick | Maintained sorted array | 0.56× · algorithm-choice<br>0.00344–0.00396 / 0.00671–0.0071      | 0.506× · algorithm-choice<br>0.00351–0.00364 / 0.00672–0.00729   | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=128)           | median   | flat    | Maintained sorted array | 0.546× · algorithm-choice<br>0.0032–0.00381 / 0.00671–0.0071      | 0.475× · algorithm-choice<br>0.00327–0.0034 / 0.00672–0.00729    | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=1024)          | median   | fenwick | Maintained sorted array | 0.29× · algorithm-choice<br>0.0297–0.149 / 0.101–0.104            | 0.291× · algorithm-choice<br>0.0283–0.0305 / 0.0995–0.101        | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=1024)          | median   | flat    | Maintained sorted array | 0.19× · algorithm-choice<br>0.0189–0.0221 / 0.101–0.104           | 0.189× · algorithm-choice<br>0.0185–0.0248 / 0.0995–0.101        | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=4096)          | median   | fenwick | Maintained sorted array | 0.235× · algorithm-choice<br>0.119–0.122 / 0.511–0.522            | 0.235× · algorithm-choice<br>0.116–0.122 / 0.499–0.517           | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=4096)          | median   | flat    | Maintained sorted array | 0.142× · algorithm-choice<br>0.0717–0.0737 / 0.511–0.522          | 0.142× · algorithm-choice<br>0.07–0.0742 / 0.499–0.517           | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=8)    | median   | fenwick | Maintained sorted array | 2.24× · algorithm-choice<br>0.000473–0.000837 / 0.000215–0.000224 | 2.29× · algorithm-choice<br>0.000487–0.000826 / 0.00021–0.000221 | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=8)    | median   | flat    | Maintained sorted array | 2.13× · algorithm-choice<br>0.000449–0.000608 / 0.000215–0.000224 | 2.15× · algorithm-choice<br>0.000454–0.000522 / 0.00021–0.000221 | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=32)   | median   | fenwick | Maintained sorted array | 0.926× · algorithm-choice<br>0.000999–0.00154 / 0.00109–0.00112   | 0.924× · algorithm-choice<br>0.00103–0.00138 / 0.00113–0.00311   | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=32)   | median   | flat    | Maintained sorted array | 0.806× · algorithm-choice<br>0.000884–0.00129 / 0.00109–0.00112   | 0.798× · algorithm-choice<br>0.000898–0.00128 / 0.00113–0.00311  | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=128)  | median   | fenwick | Maintained sorted array | 0.546× · algorithm-choice<br>0.00313–0.0033 / 0.00575–0.00623     | 0.542× · algorithm-choice<br>0.00314–0.00333 / 0.00576–0.00623   | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=128)  | median   | flat    | Maintained sorted array | 0.426× · algorithm-choice<br>0.00247–0.00258 / 0.00575–0.00623    | 0.413× · algorithm-choice<br>0.00247–0.00259 / 0.00576–0.00623   | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=1024) | median   | fenwick | Maintained sorted array | 0.381× · algorithm-choice<br>0.0233–0.025 / 0.0614–0.0624         | 0.379× · algorithm-choice<br>0.0235–0.0239 / 0.061–0.064         | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=1024) | median   | flat    | Maintained sorted array | 0.283× · algorithm-choice<br>0.0176–0.0182 / 0.0614–0.0624        | 0.288× · algorithm-choice<br>0.0176–0.0181 / 0.061–0.064         | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=4096) | median   | fenwick | Maintained sorted array | 0.341× · algorithm-choice<br>0.0921–0.0946 / 0.27–0.275           | 0.345× · algorithm-choice<br>0.0926–0.0948 / 0.268–0.275         | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=4096) | median   | flat    | Maintained sorted array | 0.259× · algorithm-choice<br>0.0704–0.0733 / 0.27–0.275           | 0.262× · algorithm-choice<br>0.0701–0.0709 / 0.268–0.275         | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |

### Query verdicts

#### sliding-window-minimum

| Fixture                 | Workload | Knotkit       | Baseline         | Run 1 ratio and ranges (ms)                           | Run 2 ratio and ranges (ms)                           | Published verdict | Nearest `notFor`                                                                                                                                                                                                                                                                                   |
| ----------------------- | -------- | ------------- | ---------------- | ----------------------------------------------------- | ----------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| random (w=8)            | minimum  | array         | Rescan on expiry | 15.6× · algorithm-choice<br>1.69–1.71 / 0.0955–0.111  | 16× · algorithm-choice<br>1.58–1.61 / 0.0933–0.114    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=8)            | minimum  | float64-array | Rescan on expiry | 16.4× · algorithm-choice<br>1.78–1.79 / 0.0955–0.111  | 17× · algorithm-choice<br>1.67–1.72 / 0.0933–0.114    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | array         | Rescan on expiry | 22.4× · algorithm-choice<br>1.73–1.75 / 0.071–0.079   | 21.7× · algorithm-choice<br>1.61–1.64 / 0.0721–0.0755 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | float64-array | Rescan on expiry | 23.7× · algorithm-choice<br>1.82–1.85 / 0.071–0.079   | 22.7× · algorithm-choice<br>1.69–1.71 / 0.0721–0.0755 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | array         | Rescan on expiry | 25.7× · algorithm-choice<br>1.74–1.74 / 0.0668–0.0681 | 24× · algorithm-choice<br>1.61–1.66 / 0.0666–0.0687   | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | float64-array | Rescan on expiry | 27× · algorithm-choice<br>1.82–1.84 / 0.0668–0.0681   | 25.1× · algorithm-choice<br>1.69–1.71 / 0.0666–0.0687 | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| increasing (w=8)        | minimum  | array         | Rescan on expiry | 7.16× · invalid<br>1.13–1.17 / 0.16–0.161             | 6.67× · invalid<br>1.06–1.07 / 0.157–0.167            | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=8)        | minimum  | float64-array | Rescan on expiry | 7.41× · invalid<br>1.18–1.22 / 0.16–0.161             | 7.06× · invalid<br>1.13–1.15 / 0.157–0.167            | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | array         | Rescan on expiry | 2.61× · invalid<br>1.13–1.15 / 0.429–0.441            | 2.43× · invalid<br>1.07–1.07 / 0.437–0.444            | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | float64-array | Rescan on expiry | 2.71× · invalid<br>1.18–1.19 / 0.429–0.441            | 2.56× · invalid<br>1.12–1.13 / 0.437–0.444            | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | array         | Rescan on expiry | 0.706× · invalid<br>1.13–1.13 / 1.59–1.61             | 0.663× · invalid<br>1.06–1.07 / 1.59–1.6              | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | float64-array | Rescan on expiry | 0.734× · invalid<br>1.18–1.18 / 1.59–1.61             | 0.701× · invalid<br>1.12–1.13 / 1.59–1.6              | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| decreasing (w=8)        | minimum  | array         | Rescan on expiry | 8.59× · algorithm-choice<br>1.3–1.33 / 0.15–0.156     | 7.84× · algorithm-choice<br>1.18–1.18 / 0.15–0.151    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=8)        | minimum  | float64-array | Rescan on expiry | 8.85× · algorithm-choice<br>1.35–1.36 / 0.15–0.156    | 8.23× · algorithm-choice<br>1.23–1.26 / 0.15–0.151    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | array         | Rescan on expiry | 8.78× · algorithm-choice<br>1.31–1.38 / 0.147–0.151   | 7.85× · algorithm-choice<br>1.17–1.18 / 0.149–0.157   | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | float64-array | Rescan on expiry | 9.01× · algorithm-choice<br>1.34–1.42 / 0.147–0.151   | 8.21× · algorithm-choice<br>1.23–1.23 / 0.149–0.157   | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | array         | Rescan on expiry | 8.73× · algorithm-choice<br>1.3–1.3 / 0.146–0.15      | 7.85× · algorithm-choice<br>1.17–1.17 / 0.149–0.15    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | float64-array | Rescan on expiry | 8.99× · algorithm-choice<br>1.33–1.34 / 0.146–0.15    | 8.25× · algorithm-choice<br>1.22–1.24 / 0.149–0.15    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | array         | Rescan on expiry | 13.9× · algorithm-choice<br>1.66–1.69 / 0.117–0.132   | 13.2× · algorithm-choice<br>1.59–1.61 / 0.119–0.121   | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | float64-array | Rescan on expiry | 14.6× · algorithm-choice<br>1.76–1.84 / 0.117–0.132   | 13.9× · algorithm-choice<br>1.66–1.69 / 0.119–0.121   | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | array         | Rescan on expiry | 8.82× · algorithm-choice<br>1.68–1.7 / 0.19–0.201     | 8.18× · algorithm-choice<br>1.62–1.62 / 0.195–0.199   | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | float64-array | Rescan on expiry | 9.32× · algorithm-choice<br>1.77–1.78 / 0.19–0.201    | 8.6× · algorithm-choice<br>1.69–1.73 / 0.195–0.199    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | array         | Rescan on expiry | 3.4× · algorithm-choice<br>1.68–1.69 / 0.492–0.506    | 3.3× · algorithm-choice<br>1.59–1.72 / 0.492–0.517    | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | float64-array | Rescan on expiry | 3.58× · algorithm-choice<br>1.77–1.77 / 0.492–0.506   | 3.4× · algorithm-choice<br>1.66–1.8 / 0.492–0.517     | algorithm-choice  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |

#### sliding-window-median

| Fixture                  | Workload | Knotkit | Baseline                | Run 1 ratio and ranges (ms)                           | Run 2 ratio and ranges (ms)                           | Published verdict | Nearest `notFor`                                                                                 |
| ------------------------ | -------- | ------- | ----------------------- | ----------------------------------------------------- | ----------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------ |
| random (w=8)             | median   | fenwick | Maintained sorted array | 1.3× · algorithm-choice<br>2.44–2.49 / 1.87–1.94      | 1.32× · algorithm-choice<br>2.46–2.56 / 1.89–2.04     | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=8)             | median   | flat    | Maintained sorted array | 4.5× · algorithm-choice<br>8.45–8.65 / 1.87–1.94      | 4.48× · algorithm-choice<br>8.63–8.87 / 1.89–2.04     | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=32)            | median   | fenwick | Maintained sorted array | 0.852× · algorithm-choice<br>2.38–2.44 / 2.79–2.84    | 0.841× · algorithm-choice<br>2.38–2.45 / 2.83–2.87    | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=32)            | median   | flat    | Maintained sorted array | 3.27× · algorithm-choice<br>9.11–9.3 / 2.79–2.84      | 3.27× · algorithm-choice<br>9.24–9.4 / 2.83–2.87      | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=128)           | median   | fenwick | Maintained sorted array | 0.583× · algorithm-choice<br>2.29–2.32 / 3.92–4.08    | 0.585× · algorithm-choice<br>2.31–2.34 / 3.95–3.98    | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=128)           | median   | flat    | Maintained sorted array | 2.37× · algorithm-choice<br>9.27–9.38 / 3.92–4.08     | 2.36× · algorithm-choice<br>9.31–9.47 / 3.95–3.98     | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=1024)          | median   | fenwick | Maintained sorted array | 0.334× · algorithm-choice<br>2.12–2.24 / 6.6–6.72     | 0.332× · algorithm-choice<br>2.12–2.16 / 6.35–7.62    | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=1024)          | median   | flat    | Maintained sorted array | 1.39× · algorithm-choice<br>9.13–10.9 / 6.6–6.72      | 1.38× · algorithm-choice<br>8.86–9.01 / 6.35–7.62     | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=4096)          | median   | fenwick | Maintained sorted array | 0.159× · algorithm-choice<br>1.64–1.69 / 10.1–10.6    | 0.159× · algorithm-choice<br>1.63–1.68 / 10.2–10.3    | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| random (w=4096)          | median   | flat    | Maintained sorted array | 0.694× · algorithm-choice<br>7.2–7.4 / 10.1–10.6      | 0.696× · algorithm-choice<br>7.16–7.25 / 10.2–10.3    | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=8)    | median   | fenwick | Maintained sorted array | 0.725× · algorithm-choice<br>1.22–1.33 / 1.71–1.81    | 0.759× · algorithm-choice<br>1.29–1.4 / 1.69–2.63     | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=8)    | median   | flat    | Maintained sorted array | 0.557× · algorithm-choice<br>0.95–0.993 / 1.71–1.81   | 0.591× · algorithm-choice<br>0.985–1.07 / 1.69–2.63   | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=32)   | median   | fenwick | Maintained sorted array | 0.509× · algorithm-choice<br>1.22–1.31 / 2.38–2.55    | 0.507× · algorithm-choice<br>1.23–1.27 / 2.39–2.55    | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=32)   | median   | flat    | Maintained sorted array | 0.377× · algorithm-choice<br>0.922–0.956 / 2.38–2.55  | 0.383× · algorithm-choice<br>0.927–0.982 / 2.39–2.55  | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=128)  | median   | fenwick | Maintained sorted array | 0.368× · algorithm-choice<br>1.2–1.24 / 3.32–3.36     | 0.369× · algorithm-choice<br>1.24–1.73 / 3.28–4.28    | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=128)  | median   | flat    | Maintained sorted array | 0.282× · algorithm-choice<br>0.915–0.944 / 3.32–3.36  | 0.279× · algorithm-choice<br>0.914–1.62 / 3.28–4.28   | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=1024) | median   | fenwick | Maintained sorted array | 0.216× · algorithm-choice<br>1.13–1.18 / 5.28–5.36    | 0.217× · algorithm-choice<br>1.14–1.19 / 5.3–5.67     | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=1024) | median   | flat    | Maintained sorted array | 0.163× · algorithm-choice<br>0.851–0.918 / 5.28–5.36  | 0.163× · algorithm-choice<br>0.866–2.8 / 5.3–5.67     | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=4096) | median   | fenwick | Maintained sorted array | 0.103× · algorithm-choice<br>0.899–0.937 / 8.83–9.02  | 0.104× · algorithm-choice<br>0.916–0.976 / 8.87–11.3  | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |
| duplicate-heavy (w=4096) | median   | flat    | Maintained sorted array | 0.0763× · algorithm-choice<br>0.674–0.692 / 8.83–9.02 | 0.0781× · algorithm-choice<br>0.691–0.721 / 8.87–11.3 | algorithm-choice  | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map. |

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
| road-network           |  51.40 s |  50.66 s |
| sliding-window-minimum |   6.76 s |   6.47 s |
| sliding-window-median  |  30.99 s |  30.70 s |
| mst                    | 262.91 s | 264.33 s |

Across 238 phase comparisons, the largest relative ratio change was 19.1%. 16 single-run verdicts differed and 0 ratios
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

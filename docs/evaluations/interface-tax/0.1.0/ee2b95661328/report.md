# Knotkit interface tax

Measured on Node.js 26.13.1 (V8 14.6.202.34-node.40), Apple M1 Pro · arm64, 10 logical cores. Source revision
`ee2b95661328acbdc033f974d057bf3871e9fdb7`, dirty working tree.

Build evidence at these sizes failed to reproduce in 22 cells, and query evidence held except in 10 cells. The report
marks those cells unstable and publishes directional claims only when both runs agree within the ratio bound.

Ratios divide Knotkit's median by the baseline median. Measurements show the Knotkit and baseline min–max p50 ranges in
milliseconds. Each cell retains both observations in `runs` when paired with a second capture. The top-level cell
verdict mirrors the combined query verdict. [Cell data](./cells.json)

## Build verdicts

### road-network

This panel produced no stable directional build verdict. 4 cells failed the cross-run rule, 4 were indistinguishable in
both runs, and 0 were invalid.

| Fixture             | Workload   | Knotkit               | Run 1 ratio and ranges (ms)                    | Run 2 ratio and ranges (ms)                    | Published verdict                                                  | Nearest `notFor`                                                                                 |
| ------------------- | ---------- | --------------------- | ---------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| rome99.gr           | one-source | adjacency-list        | 7.41× · indist.<br>0.358–0.369 / 0.0474–0.0692 | 7.42× · indist.<br>0.361–0.374 / 0.0483–0.0778 | indist.                                                            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| rome99.gr           | one-source | compressed-sparse-row | 4.82× · indist.<br>0.233–0.243 / 0.0474–0.0692 | 4.83× · indist.<br>0.238–0.249 / 0.0483–0.0778 | indist.                                                            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| rome99.gr           | to-target  | adjacency-list        | 7.41× · indist.<br>0.358–0.369 / 0.0474–0.0692 | 7.42× · indist.<br>0.361–0.374 / 0.0483–0.0778 | indist.                                                            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| rome99.gr           | to-target  | compressed-sparse-row | 4.82× · indist.<br>0.233–0.243 / 0.0474–0.0692 | 4.83× · indist.<br>0.238–0.249 / 0.0483–0.0778 | indist.                                                            | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | one-source | adjacency-list        | 7.8× · slower<br>27.7–28.8 / 3.37–3.83         | 9.64× · indist.<br>29.7–43.5 / 3.79–6.25       | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable. | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | one-source | compressed-sparse-row | 5.05× · slower<br>18.2–18.5 / 3.37–3.83        | 5.31× · indist.<br>20.3–34.5 / 3.79–6.25       | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable. | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | to-target  | adjacency-list        | 7.8× · slower<br>27.7–28.8 / 3.37–3.83         | 9.64× · indist.<br>29.7–43.5 / 3.79–6.25       | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable. | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | to-target  | compressed-sparse-row | 5.05× · slower<br>18.2–18.5 / 3.37–3.83        | 5.31× · indist.<br>20.3–34.5 / 3.79–6.25       | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable. | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |

### sliding-window-minimum

| Fixture                 | Workload | Knotkit       | Run 1 ratio and ranges (ms)                            | Run 2 ratio and ranges (ms)                            | Published verdict                                                                                                                  | Nearest `notFor`                                                                                                                                                                                                                                                                                   |
| ----------------------- | -------- | ------------- | ------------------------------------------------------ | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| random (w=8)            | minimum  | array         | 47.4× · indist.<br>0.00381–0.00519 / 8.3e-05–0.000333  | 57.5× · indist.<br>0.00327–0.00944 / 8.3e-05–0.000291  | indist.                                                                                                                            | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=8)            | minimum  | float64-array | 53.5× · indist.<br>0.004–0.00477 / 8.3e-05–0.000333    | 52.2× · indist.<br>0.00383–0.0207 / 8.3e-05–0.000291   | indist.                                                                                                                            | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | array         | 47× · slower<br>0.00546–0.0065 / 8.4e-05–0.000125      | 53.2× · indist.<br>0.00613–0.00858 / 8.4e-05–0.000125  | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable.                                                                 | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | float64-array | 50.3× · slower<br>0.0059–0.00669 / 8.4e-05–0.000125    | 65.2× · indist.<br>0.00633–0.0135 / 8.4e-05–0.000125   | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable.                                                                 | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | array         | 76× · slower<br>0.0151–0.0169 / 0.000167–0.000208      | 146× · indist.<br>0.0171–0.0442 / 0.000167–0.000209    | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable. Run 2's ratio moved 91.8% from run 1, beyond the 35% bound.     | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | float64-array | 83.8× · slower<br>0.0168–0.0188 / 0.000167–0.000208    | 116× · indist.<br>0.024–0.0442 / 0.000167–0.000209     | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable. Run 2's ratio moved 38.5% from run 1, beyond the 35% bound.     | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| increasing (w=8)        | minimum  | array         | 10.2× · invalid<br>0.00233–0.00383 / 0.000313–0.000334 | 11.4× · invalid<br>0.0024–0.00521 / 0.000291–0.000334  | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward.      | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=8)        | minimum  | float64-array | 12.3× · invalid<br>0.00285–0.0044 / 0.000313–0.000334  | 14.1× · invalid<br>0.00254–0.00575 / 0.000291–0.000334 | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward.      | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | array         | 48× · invalid<br>0.00369–0.00562 / 8.4e-05–0.000125    | 39.8× · invalid<br>0.00387–0.00846 / 8.4e-05–0.000125  | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward.      | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | float64-array | 61.8× · invalid<br>0.00627–0.00667 / 8.4e-05–0.000125  | 58× · invalid<br>0.00496–0.0215 / 8.4e-05–0.000125     | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward.      | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | array         | 60.9× · invalid<br>0.00917–0.0106 / 0.000167–0.000188  | 38.4× · invalid<br>0.00933–0.0106 / 0.00025–0.000772   | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward.      | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | float64-array | 67.2× · invalid<br>0.011–0.0117 / 0.000167–0.000188    | 40.2× · invalid<br>0.0102–0.0122 / 0.00025–0.000772    | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward.      | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| decreasing (w=8)        | minimum  | array         | 91.3× · indist.<br>0.00342–0.00483 / 4.2e-05–6.25e-05  | 97.2× · indist.<br>0.00302–0.00617 / 4.2e-05–8.3e-05   | indist.                                                                                                                            | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=8)        | minimum  | float64-array | 102× · indist.<br>0.00329–0.00525 / 4.2e-05–6.25e-05   | 90.3× · indist.<br>0.00302–0.00529 / 4.2e-05–8.3e-05   | indist.                                                                                                                            | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | array         | 71.3× · indist.<br>0.00417–0.00804 / 8.3e-05–8.35e-05  | 56.7× · indist.<br>0.00421–0.00619 / 8.3e-05–8.35e-05  | indist.                                                                                                                            | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | float64-array | 72.8× · indist.<br>0.00444–0.00823 / 8.3e-05–8.35e-05  | 66.3× · indist.<br>0.00394–0.00679 / 8.3e-05–8.35e-05  | indist.                                                                                                                            | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | array         | 75.6× · slower<br>0.0117–0.0153 / 0.000125–0.000167    | 73.6× · indist.<br>0.0114–0.0334 / 0.000167–0.000167   | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable.                                                                 | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | float64-array | 69.2× · slower<br>0.0114–0.0146 / 0.000125–0.000167    | 78× · indist.<br>0.011–0.0267 / 0.000167–0.000167      | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable.                                                                 | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | array         | 87× · indist.<br>0.00371–0.0074 / 4.2e-05–8.3e-05      | 152× · indist.<br>0.00354–0.00806 / 4.2e-05–4.2e-05    | unstable<br>Run 1 was indistinguishable. Run 2 was indistinguishable. Run 2's ratio moved 74.5% from run 1, beyond the 35% bound.  | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | float64-array | 77.3× · indist.<br>0.00358–0.015 / 4.2e-05–8.3e-05     | 165× · indist.<br>0.00381–0.0142 / 4.2e-05–4.2e-05     | unstable<br>Run 1 was indistinguishable. Run 2 was indistinguishable. Run 2's ratio moved 113.0% from run 1, beyond the 35% bound. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | array         | 78.8× · slower<br>0.00577–0.0074 / 8.3e-05–8.4e-05     | 86.6× · slower<br>0.006–0.00796 / 8.3e-05–8.4e-05      | slower                                                                                                                             | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | float64-array | 76.6× · slower<br>0.00633–0.00746 / 8.3e-05–8.4e-05    | 98.9× · indist.<br>0.00765–0.0153 / 8.3e-05–8.4e-05    | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable.                                                                 | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | array         | 87.8× · slower<br>0.0141–0.0184 / 0.000146–0.000167    | 105× · indist.<br>0.0152–0.0291 / 0.000167–0.000438    | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable.                                                                 | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | float64-array | 124× · slower<br>0.0173–0.0222 / 0.000146–0.000167     | 98.6× · indist.<br>0.0181–0.0525 / 0.000167–0.000438   | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable.                                                                 | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |

### sliding-window-median

| Fixture                  | Workload | Knotkit           | Run 1 ratio and ranges (ms)                         | Run 2 ratio and ranges (ms)                           | Published verdict                                                                                                              | Nearest `notFor`                                                                                            |
| ------------------------ | -------- | ----------------- | --------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| random (w=8)             | median   | fenwick           | 1.6× · slower<br>0.0119–0.0159 / 0.00846–0.00885    | 2.34× · indist.<br>0.0142–0.0243 / 0.00865–0.0115     | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable. Run 2's ratio moved 46.7% from run 1, beyond the 35% bound. | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=8)             | median   | flat              | 1.88× · indist.<br>0.0121–0.0222 / 0.00846–0.00885  | 3.21× · slower<br>0.0272–0.0361 / 0.00865–0.0115      | unstable<br>Run 1 was indistinguishable. Run 2 was knotkit-slower. Run 2's ratio moved 70.6% from run 1, beyond the 35% bound. | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=8)             | median   | indexed-skip-list | 2.71× · slower<br>0.022–0.0271 / 0.00846–0.00885    | 2.87× · slower<br>0.0248–0.0327 / 0.00865–0.0115      | slower                                                                                                                         | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=32)            | median   | fenwick           | 1.21× · indist.<br>0.0106–0.016 / 0.00933–0.0114    | 1.31× · indist.<br>0.0114–0.0379 / 0.0111–0.0144      | indist.                                                                                                                        | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=32)            | median   | flat              | 1.68× · indist.<br>0.0132–0.0225 / 0.00933–0.0114   | 2.44× · slower<br>0.0273–0.0369 / 0.0111–0.0144       | unstable<br>Run 1 was indistinguishable. Run 2 was knotkit-slower. Run 2's ratio moved 45.0% from run 1, beyond the 35% bound. | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=32)            | median   | indexed-skip-list | 3× · slower<br>0.0291–0.0348 / 0.00933–0.0114       | 2.69× · slower<br>0.0324–0.0405 / 0.0111–0.0144       | slower                                                                                                                         | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=128)           | median   | fenwick           | 0.793× · indist.<br>0.0132–0.0376 / 0.0178–0.0207   | 0.87× · indist.<br>0.0147–0.0284 / 0.0186–0.0246      | indist.                                                                                                                        | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=128)           | median   | flat              | 1.3× · indist.<br>0.0177–0.0385 / 0.0178–0.0207     | 1.19× · indist.<br>0.0187–0.0337 / 0.0186–0.0246      | indist.                                                                                                                        | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=128)           | median   | indexed-skip-list | 2.8× · slower<br>0.0511–0.063 / 0.0178–0.0207       | 2.76× · slower<br>0.0527–0.0609 / 0.0186–0.0246       | slower                                                                                                                         | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=1024)          | median   | fenwick           | 0.395× · faster<br>0.0402–0.0553 / 0.114–0.122      | 0.335× · faster<br>0.0391–0.046 / 0.116–0.123         | faster                                                                                                                         | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=1024)          | median   | flat              | 0.334× · indist.<br>0.0309–0.0488 / 0.114–0.122     | 0.298× · faster<br>0.0329–0.0429 / 0.116–0.123        | unstable<br>Run 1 was indistinguishable. Run 2 was knotkit-faster.                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=1024)          | median   | indexed-skip-list | 2.48× · slower<br>0.29–0.307 / 0.114–0.122          | 2.53× · slower<br>0.29–0.307 / 0.116–0.123            | slower                                                                                                                         | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=4096)          | median   | fenwick           | 0.251× · faster<br>0.131–0.147 / 0.509–0.534        | 0.247× · faster<br>0.125–0.13 / 0.51–0.513            | faster                                                                                                                         | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=4096)          | median   | flat              | 0.171× · faster<br>0.0842–0.102 / 0.509–0.534       | 0.156× · faster<br>0.0777–0.0851 / 0.51–0.513         | faster                                                                                                                         | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=4096)          | median   | indexed-skip-list | 2.55× · slower<br>1.34–1.37 / 0.509–0.534           | 2.63× · slower<br>1.32–1.36 / 0.51–0.513              | slower                                                                                                                         | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=8)         | median   | indexed-skip-list | 2.74× · slower<br>0.0213–0.0243 / 0.00823–0.0099    | 2.3× · indist.<br>0.0184–0.0226 / 0.008–0.0145        | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable.                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=32)        | median   | indexed-skip-list | 2.62× · slower<br>0.0246–0.0294 / 0.0086–0.0104     | 2.68× · slower<br>0.0209–0.0256 / 0.00821–0.00875     | slower                                                                                                                         | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=128)       | median   | indexed-skip-list | 4.04× · slower<br>0.0432–0.044 / 0.00983–0.0121     | 4.31× · slower<br>0.0382–0.0425 / 0.00923–0.0101      | slower                                                                                                                         | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=1024)      | median   | indexed-skip-list | 10.6× · slower<br>0.226–0.266 / 0.0202–0.0224       | 11.8× · slower<br>0.218–0.23 / 0.0183–0.0192          | slower                                                                                                                         | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=4096)      | median   | indexed-skip-list | 17.3× · slower<br>0.887–0.914 / 0.0506–0.0517       | 18.2× · slower<br>0.866–0.882 / 0.0479–0.0502         | slower                                                                                                                         | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=8)    | median   | fenwick           | 1.21× · indist.<br>0.00848–0.0154 / 0.00877–0.0105  | 1.05× · indist.<br>0.0086–0.0089 / 0.00804–0.00825    | indist.                                                                                                                        | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=8)    | median   | flat              | 0.94× · indist.<br>0.00871–0.0104 / 0.00877–0.0105  | 1.04× · indist.<br>0.00831–0.00885 / 0.00804–0.00825  | indist.                                                                                                                        | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=8)    | median   | indexed-skip-list | 2.37× · slower<br>0.0206–0.0227 / 0.00877–0.0105    | 2.31× · slower<br>0.0149–0.0214 / 0.00804–0.00825     | slower                                                                                                                         | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=32)   | median   | fenwick           | 1.11× · indist.<br>0.0109–0.0116 / 0.00987–0.0116   | 0.973× · indist.<br>0.00879–0.0096 / 0.00913–0.00942  | indist.                                                                                                                        | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=32)   | median   | flat              | 0.996× · indist.<br>0.00906–0.0123 / 0.00987–0.0116 | 0.952× · indist.<br>0.00873–0.00879 / 0.00913–0.00942 | indist.                                                                                                                        | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=32)   | median   | indexed-skip-list | 2.49× · slower<br>0.0244–0.0276 / 0.00987–0.0116    | 2.51× · slower<br>0.0208–0.0256 / 0.00913–0.00942     | slower                                                                                                                         | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=128)  | median   | fenwick           | 0.704× · faster<br>0.0129–0.0164 / 0.0177–0.0196    | 0.703× · faster<br>0.011–0.0132 / 0.0158–0.0181       | faster                                                                                                                         | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=128)  | median   | flat              | 0.589× · faster<br>0.0105–0.013 / 0.0177–0.0196     | 0.63× · faster<br>0.0103–0.0105 / 0.0158–0.0181       | faster                                                                                                                         | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=128)  | median   | indexed-skip-list | 2.42× · slower<br>0.0464–0.0505 / 0.0177–0.0196     | 2.66× · slower<br>0.0419–0.0469 / 0.0158–0.0181       | slower                                                                                                                         | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=1024) | median   | fenwick           | 0.397× · faster<br>0.0333–0.0341 / 0.0808–0.0877    | 0.399× · faster<br>0.031–0.0319 / 0.0767–0.0801       | faster                                                                                                                         | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=1024) | median   | flat              | 0.313× · faster<br>0.026–0.033 / 0.0808–0.0877      | 0.318× · faster<br>0.0248–0.0254 / 0.0767–0.0801      | faster                                                                                                                         | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=1024) | median   | indexed-skip-list | 3.04× · slower<br>0.254–0.26 / 0.0808–0.0877        | 3.2× · slower<br>0.247–0.254 / 0.0767–0.0801          | slower                                                                                                                         | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=4096) | median   | fenwick           | 0.348× · faster<br>0.103–0.107 / 0.299–0.308        | 0.344× · faster<br>0.0985–0.105 / 0.287–0.305         | faster                                                                                                                         | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=4096) | median   | flat              | 0.268× · faster<br>0.0787–0.0813 / 0.299–0.308      | 0.256× · faster<br>0.0744–0.0773 / 0.287–0.305        | faster                                                                                                                         | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=4096) | median   | indexed-skip-list | 3.4× · slower<br>1–1.05 / 0.299–0.308               | 3.42× · slower<br>0.996–1.04 / 0.287–0.305            | slower                                                                                                                         | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |

### mst

| Fixture                    | Workload | Knotkit          | Run 1 ratio and ranges (ms)                        | Run 2 ratio and ranges (ms)                          | Published verdict                                                  | Nearest `notFor`                                                                                                  |
| -------------------------- | -------- | ---------------- | -------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| input_random_33_1000.txt   | prim     | binary           | 1.46× · indist.<br>0.0873–0.204 / 0.0514–0.0728    | 1.38× · indist.<br>0.0861–0.204 / 0.0503–0.124       | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | k=2              | 1.46× · indist.<br>0.0843–0.204 / 0.0514–0.0728    | 1.69× · indist.<br>0.0847–0.199 / 0.0503–0.124       | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | k=4              | 1.39× · indist.<br>0.0873–0.205 / 0.0514–0.0728    | 1.43× · indist.<br>0.0866–0.199 / 0.0503–0.124       | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | k=8              | 1.42× · indist.<br>0.0847–0.204 / 0.0514–0.0728    | 1.31× · indist.<br>0.0839–0.117 / 0.0503–0.124       | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | kruskal  | indexed          | 1.26× · indist.<br>0.00183–0.002 / 0.00121–0.00246 | 1.24× · indist.<br>0.00185–0.00223 / 0.00123–0.00254 | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_33_1000.txt   | kruskal  | object           | 42.5× · indist.<br>0.0627–0.067 / 0.00121–0.00246  | 39.9× · indist.<br>0.0614–0.0694 / 0.00123–0.00254   | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_33_1000.txt   | kruskal  | struct-of-arrays | 45.2× · indist.<br>0.0665–0.0703 / 0.00121–0.00246 | 43.5× · indist.<br>0.0679–0.0721 / 0.00123–0.00254   | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_49_10000.txt  | prim     | binary           | 1.97× · slower<br>0.954–1.17 / 0.498–0.538         | 1.9× · slower<br>0.971–1 / 0.51–0.522                | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | k=2              | 1.95× · slower<br>0.952–1.05 / 0.498–0.538         | 1.91× · slower<br>0.976–1.01 / 0.51–0.522            | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | k=4              | 1.96× · slower<br>0.97–1.05 / 0.498–0.538          | 1.9× · slower<br>0.972–0.985 / 0.51–0.522            | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | k=8              | 1.94× · slower<br>0.954–1.04 / 0.498–0.538         | 1.89× · slower<br>0.959–0.987 / 0.51–0.522           | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | kruskal  | indexed          | 0.693× · faster<br>0.0111–0.0133 / 0.0159–0.0186   | 0.687× · faster<br>0.0119–0.0135 / 0.0169–0.0189     | faster                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_49_10000.txt  | kruskal  | object           | 44.8× · slower<br>0.79–0.882 / 0.0159–0.0186       | 45.8× · slower<br>0.807–0.822 / 0.0169–0.0189        | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_49_10000.txt  | kruskal  | struct-of-arrays | 43.1× · slower<br>0.766–0.856 / 0.0159–0.0186      | 43.6× · slower<br>0.771–0.784 / 0.0169–0.0189        | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_57_40000.txt  | prim     | binary           | 2.3× · slower<br>5.48–5.92 / 2.29–2.78             | 1.89× · slower<br>4.61–4.83 / 2.46–2.89              | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | k=2              | 2.2× · slower<br>4.81–5.66 / 2.29–2.78             | 1.86× · slower<br>4.49–4.84 / 2.46–2.89              | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | k=4              | 2.26× · slower<br>5.34–5.95 / 2.29–2.78            | 1.84× · slower<br>4.54–5 / 2.46–2.89                 | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | k=8              | 2.3× · slower<br>5.41–5.61 / 2.29–2.78             | 1.88× · slower<br>4.61–5.34 / 2.46–2.89              | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | kruskal  | indexed          | 0.824× · indist.<br>0.0297–0.0451 / 0.0316–0.0586  | 0.606× · indist.<br>0.0281–0.0508 / 0.049–0.0553     | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_57_40000.txt  | kruskal  | object           | 67.1× · indist.<br>3.47–3.61 / 0.0316–0.0586       | 69.8× · slower<br>3.36–3.73 / 0.049–0.0553           | unstable<br>Run 1 was indistinguishable. Run 2 was knotkit-slower. | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_57_40000.txt  | kruskal  | struct-of-arrays | 62.7× · indist.<br>3.33–3.39 / 0.0316–0.0586       | 65.8× · slower<br>3.28–3.39 / 0.049–0.0553           | unstable<br>Run 1 was indistinguishable. Run 2 was knotkit-slower. | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_65_100000.txt | prim     | binary           | 3.01× · slower<br>17.2–18.2 / 5.78–6               | 2.66× · slower<br>15.2–17.5 / 5.84–5.99              | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | k=2              | 3.07× · slower<br>17.2–18.4 / 5.78–6               | 2.7× · slower<br>15.6–16.5 / 5.84–5.99               | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | k=4              | 3.02× · slower<br>17.3–18.4 / 5.78–6               | 2.79× · slower<br>15.7–17.9 / 5.84–5.99              | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | k=8              | 2.92× · slower<br>17.1–18.1 / 5.78–6               | 2.65× · slower<br>15.6–16.7 / 5.84–5.99              | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | kruskal  | indexed          | 0.823× · faster<br>0.0998–0.12 / 0.122–0.142       | 0.78× · faster<br>0.102–0.116 / 0.129–0.139          | faster                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_65_100000.txt | kruskal  | object           | 77.1× · slower<br>9.42–11.5 / 0.122–0.142          | 69.9× · slower<br>8.98–10.3 / 0.129–0.139            | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_65_100000.txt | kruskal  | struct-of-arrays | 72.9× · slower<br>8.94–11.4 / 0.122–0.142          | 63.4× · slower<br>8.13–8.63 / 0.129–0.139            | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |

## Query verdicts

### road-network

| Fixture             | Workload   | Knotkit               | Run 1 ratio and ranges (ms)               | Run 2 ratio and ranges (ms)               | Published verdict                                                  | Nearest `notFor`                                                                                 |
| ------------------- | ---------- | --------------------- | ----------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| rome99.gr           | one-source | adjacency-list        | 4.21× · slower<br>1.24–1.26 / 0.285–0.36  | 4.11× · slower<br>1.29–1.35 / 0.305–0.371 | slower                                                             | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| rome99.gr           | one-source | compressed-sparse-row | 4.17× · slower<br>1.23–1.25 / 0.285–0.36  | 4.1× · slower<br>1.29–1.34 / 0.305–0.371  | slower                                                             | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| rome99.gr           | to-target  | adjacency-list        | 4.26× · slower<br>1.16–1.21 / 0.274–0.331 | 4.4× · slower<br>1.21–1.39 / 0.277–0.349  | slower                                                             | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| rome99.gr           | to-target  | compressed-sparse-row | 4.27× · slower<br>1.17–1.24 / 0.274–0.331 | 4.39× · slower<br>1.21–1.42 / 0.277–0.349 | slower                                                             | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | one-source | adjacency-list        | 3.83× · slower<br>124–131 / 32.4–33.4     | 3.76× · slower<br>127–139 / 33.9–35.3     | slower                                                             | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | one-source | compressed-sparse-row | 3.82× · slower<br>124–126 / 32.4–33.4     | 3.83× · slower<br>129–135 / 33.9–35.3     | slower                                                             | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | to-target  | adjacency-list        | 3.65× · slower<br>43.9–44.6 / 11.9–12.5   | 3.55× · indist.<br>44.5–59.3 / 12.1–18.3  | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable. | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |
| USA-road-d.NY.gr.gz | to-target  | compressed-sparse-row | 3.67× · slower<br>43.9–44.6 / 11.9–12.5   | 3.54× · indist.<br>44.4–49.3 / 12.1–18.3  | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable. | an ordered frontier of your own, such as A* with a heuristic (outside)<br>Route to knotkit/heap. |

### sliding-window-minimum

| Fixture                 | Workload | Knotkit       | Run 1 ratio and ranges (ms)                 | Run 2 ratio and ranges (ms)                  | Published verdict                                                                                                             | Nearest `notFor`                                                                                                                                                                                                                                                                                   |
| ----------------------- | -------- | ------------- | ------------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| random (w=8)            | minimum  | array         | 18.8× · slower<br>1.68–1.69 / 0.0877–0.106  | 16.2× · slower<br>1.66–1.71 / 0.0939–0.111   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=8)            | minimum  | float64-array | 20× · slower<br>1.78–1.8 / 0.0877–0.106     | 17.3× · slower<br>1.78–1.89 / 0.0939–0.111   | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | array         | 24.1× · slower<br>1.72–1.76 / 0.0698–0.0748 | 22.2× · slower<br>1.67–1.87 / 0.0699–0.0876  | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=32)           | minimum  | float64-array | 25.4× · slower<br>1.82–1.93 / 0.0698–0.0748 | 24.4× · indist.<br>1.79–2.73 / 0.0699–0.0876 | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable.                                                            | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | array         | 26.1× · slower<br>1.73–1.75 / 0.0667–0.0674 | 24.7× · indist.<br>1.68–3.34 / 0.0674–0.0715 | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable.                                                            | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| random (w=128)          | minimum  | float64-array | 27.4× · slower<br>1.82–1.84 / 0.0667–0.0674 | 26× · indist.<br>1.79–3.51 / 0.0674–0.0715   | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable.                                                            | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| increasing (w=8)        | minimum  | array         | 7.15× · invalid<br>1.13–1.14 / 0.157–0.16   | 6.89× · invalid<br>1.11–1.14 / 0.16–0.165    | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=8)        | minimum  | float64-array | 7.41× · invalid<br>1.17–1.18 / 0.157–0.16   | 7.25× · invalid<br>1.17–1.2 / 0.16–0.165     | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | array         | 2.6× · invalid<br>1.12–1.14 / 0.433–0.438   | 2.48× · invalid<br>1.09–1.15 / 0.435–0.449   | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=32)       | minimum  | float64-array | 2.71× · invalid<br>1.16–1.18 / 0.433–0.438  | 2.63× · invalid<br>1.16–1.19 / 0.435–0.449   | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | array         | 0.716× · invalid<br>1.12–1.12 / 1.55–1.57   | 0.697× · invalid<br>1.12–1.14 / 1.6–3.32     | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| increasing (w=128)      | minimum  | float64-array | 0.745× · invalid<br>1.16–1.17 / 1.55–1.57   | 0.726× · invalid<br>1.16–1.19 / 1.6–3.32     | invalid<br>Rule 7 applies. The known nondecreasing input only appends or expires positions, so both cursors can move forward. | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (inside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost.  |
| decreasing (w=8)        | minimum  | array         | 8.74× · slower<br>1.29–1.32 / 0.148–0.155   | 8.32× · slower<br>1.23–1.27 / 0.148–0.156    | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=8)        | minimum  | float64-array | 9.06× · slower<br>1.33–1.39 / 0.148–0.155   | 8.68× · slower<br>1.29–1.32 / 0.148–0.156    | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | array         | 8.71× · slower<br>1.3–1.35 / 0.15–0.155     | 8.34× · slower<br>1.24–1.27 / 0.148–0.172    | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=32)       | minimum  | float64-array | 9.08× · slower<br>1.35–1.39 / 0.15–0.155    | 8.69× · slower<br>1.3–1.45 / 0.148–0.172     | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | array         | 8.69× · slower<br>1.29–1.3 / 0.148–0.152    | 8.38× · slower<br>1.22–1.26 / 0.148–0.153    | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| decreasing (w=128)      | minimum  | float64-array | 9.01× · slower<br>1.33–1.35 / 0.148–0.152   | 8.81× · slower<br>1.3–1.33 / 0.148–0.153     | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | array         | 14× · slower<br>1.67–1.7 / 0.118–0.128      | 13.5× · slower<br>1.62–1.68 / 0.119–0.132    | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=8)   | minimum  | float64-array | 15.1× · slower<br>1.78–1.82 / 0.118–0.128   | 14.4× · slower<br>1.74–1.8 / 0.119–0.132     | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | array         | 8.53× · slower<br>1.67–1.73 / 0.197–0.204   | 8.19× · slower<br>1.67–1.8 / 0.204–0.207     | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=32)  | minimum  | float64-array | 9.05× · slower<br>1.79–1.81 / 0.197–0.204   | 8.79× · slower<br>1.79–2 / 0.204–0.207       | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | array         | 3.33× · slower<br>1.66–1.72 / 0.492–0.511   | 3.3× · slower<br>1.66–1.75 / 0.503–0.531     | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |
| duplicate-heavy (w=128) | minimum  | float64-array | 3.52× · slower<br>1.78–1.81 / 0.492–0.511   | 3.5× · slower<br>1.77–1.8 / 0.503–0.531      | slower                                                                                                                        | a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices (outside)<br>Route to a pre-sized Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps or grows, so a deque only adds cost. |

### sliding-window-median

| Fixture                  | Workload | Knotkit           | Run 1 ratio and ranges (ms)                 | Run 2 ratio and ranges (ms)                | Published verdict                                                  | Nearest `notFor`                                                                                            |
| ------------------------ | -------- | ----------------- | ------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| random (w=8)             | median   | fenwick           | 1.37× · slower<br>2.55–2.61 / 1.85–1.93     | 1.35× · slower<br>2.61–2.7 / 1.94–2.04     | slower                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=8)             | median   | flat              | 4.57× · slower<br>8.53–8.64 / 1.85–1.93     | 4.9× · slower<br>8.85–10.7 / 1.94–2.04     | slower                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=8)             | median   | indexed-skip-list | 2.88× · slower<br>5.37–5.53 / 1.85–1.93     | 2.98× · slower<br>5.66–6.08 / 1.94–2.04    | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=32)            | median   | fenwick           | 0.872× · faster<br>2.5–2.57 / 2.83–2.9      | 0.869× · faster<br>2.48–2.59 / 2.89–2.95   | faster                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=32)            | median   | flat              | 3.24× · slower<br>9.28–9.47 / 2.83–2.9      | 3.28× · slower<br>9.45–9.79 / 2.89–2.95    | slower                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=32)            | median   | indexed-skip-list | 2.48× · slower<br>7.13–7.35 / 2.83–2.9      | 2.51× · slower<br>7.24–7.44 / 2.89–2.95    | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=128)           | median   | fenwick           | 0.616× · faster<br>2.42–2.45 / 3.91–3.96    | 0.603× · faster<br>2.36–2.42 / 3.93–4.08   | faster                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=128)           | median   | flat              | 2.37× · slower<br>9.34–9.38 / 3.91–3.96     | 2.35× · slower<br>9.31–9.61 / 3.93–4.08    | slower                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=128)           | median   | indexed-skip-list | 2.1× · slower<br>8.28–8.36 / 3.91–3.96      | 2.12× · slower<br>8.35–8.48 / 3.93–4.08    | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=1024)          | median   | fenwick           | 0.335× · faster<br>2.13–2.2 / 6.36–6.53     | 0.329× · faster<br>2.08–2.14 / 6.36–6.44   | faster                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=1024)          | median   | flat              | 1.38× · slower<br>8.89–9.13 / 6.36–6.53     | 1.4× · slower<br>8.92–9.06 / 6.36–6.44     | slower                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=1024)          | median   | indexed-skip-list | 1.73× · slower<br>10.9–11.2 / 6.36–6.53     | 1.73× · slower<br>10.8–11.1 / 6.36–6.44    | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| random (w=4096)          | median   | fenwick           | 0.159× · faster<br>1.65–1.98 / 10.4–11.7    | 0.16× · faster<br>1.61–1.67 / 10.2–10.6    | faster                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=4096)          | median   | flat              | 0.681× · faster<br>7.28–8.14 / 10.4–11.7    | 0.703× · faster<br>7.14–7.38 / 10.2–10.6   | faster                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| random (w=4096)          | median   | indexed-skip-list | 1.21× · slower<br>13–13.4 / 10.4–11.7       | 1.19× · slower<br>11.7–12.6 / 10.2–10.6    | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=8)         | median   | indexed-skip-list | 3.95× · slower<br>4.57–4.79 / 1.16–1.19     | 3.87× · slower<br>4.31–4.39 / 1.12–1.14    | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=32)        | median   | indexed-skip-list | 3.82× · slower<br>6.06–6.52 / 1.61–1.93     | 3.74× · slower<br>5.67–5.79 / 1.49–1.56    | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=128)       | median   | indexed-skip-list | 2.99× · indist.<br>7.18–11.3 / 2.57–3.26    | 2.6× · slower<br>6.37–6.49 / 2.47–2.51     | unstable<br>Run 1 was indistinguishable. Run 2 was knotkit-slower. | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=1024)      | median   | indexed-skip-list | 1.66× · slower<br>7.76–9.63 / 4.81–6.22     | 1.6× · slower<br>7.3–7.54 / 4.61–4.72      | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| increasing (w=4096)      | median   | indexed-skip-list | 0.874× · indist.<br>7.4–9.55 / 8.78–9.39    | 0.796× · faster<br>6.36–7.22 / 8.35–8.45   | unstable<br>Run 1 was indistinguishable. Run 2 was knotkit-faster. | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=8)    | median   | fenwick           | 0.76× · faster<br>1.29–1.34 / 1.71–1.75     | 0.734× · faster<br>1.23–1.25 / 1.66–1.7    | faster                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=8)    | median   | flat              | 0.575× · faster<br>0.987–1.01 / 1.71–1.75   | 0.554× · faster<br>0.924–0.946 / 1.66–1.7  | faster                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=8)    | median   | indexed-skip-list | 3.28× · slower<br>5.61–5.84 / 1.71–1.75     | 3.25× · slower<br>5.44–5.58 / 1.66–1.7     | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=32)   | median   | fenwick           | 0.519× · faster<br>1.3–1.32 / 2.43–2.61     | 0.508× · faster<br>1.21–1.23 / 2.38–2.42   | faster                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=32)   | median   | flat              | 0.384× · faster<br>0.962–0.982 / 2.43–2.61  | 0.377× · faster<br>0.9–0.941 / 2.38–2.42   | faster                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=32)   | median   | indexed-skip-list | 2.87× · slower<br>7.21–7.58 / 2.43–2.61     | 2.92× · slower<br>6.92–7.06 / 2.38–2.42    | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=128)  | median   | fenwick           | 0.381× · faster<br>1.28–1.3 / 3.32–3.48     | 0.368× · faster<br>1.19–1.21 / 3.2–3.28    | faster                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=128)  | median   | flat              | 0.278× · faster<br>0.922–0.97 / 3.32–3.48   | 0.276× · faster<br>0.878–0.897 / 3.2–3.28  | faster                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=128)  | median   | indexed-skip-list | 2.35× · slower<br>7.89–8.08 / 3.32–3.48     | 2.37× · slower<br>7.61–7.67 / 3.2–3.28     | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=1024) | median   | fenwick           | 0.224× · faster<br>1.18–1.22 / 5.38–5.56    | 0.214× · faster<br>1.11–1.13 / 5.22–5.32   | faster                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=1024) | median   | flat              | 0.165× · faster<br>0.868–0.899 / 5.38–5.56  | 0.158× · faster<br>0.822–0.846 / 5.22–5.32 | faster                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=1024) | median   | indexed-skip-list | 1.63× · slower<br>8.64–8.88 / 5.38–5.56     | 1.64× · slower<br>8.55–8.75 / 5.22–5.32    | slower                                                             | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |
| duplicate-heavy (w=4096) | median   | fenwick           | 0.105× · faster<br>0.962–0.971 / 9.05–9.41  | 0.102× · faster<br>0.896–0.906 / 8.8–8.96  | faster                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=4096) | median   | flat              | 0.0779× · faster<br>0.689–0.728 / 9.05–9.41 | 0.0755× · faster<br>0.659–0.697 / 8.8–8.96 | faster                                                             | rank keys under a custom comparator or store payloads (outside)<br>Route to knotkit/ordered-map.            |
| duplicate-heavy (w=4096) | median   | indexed-skip-list | 0.919× · indist.<br>8.35–8.52 / 9.05–9.41   | 0.946× · indist.<br>8.27–8.49 / 8.8–8.96   | indist.                                                            | rank and selection over bounded unsigned integer IDs without payloads (outside)<br>Route to knotkit/bitset. |

### mst

| Fixture                    | Workload | Knotkit          | Run 1 ratio and ranges (ms)                  | Run 2 ratio and ranges (ms)                   | Published verdict                                                  | Nearest `notFor`                                                                                                  |
| -------------------------- | -------- | ---------------- | -------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| input_random_33_1000.txt   | prim     | binary           | 2.05× · slower<br>0.889–0.934 / 0.447–0.465  | 2.04× · slower<br>0.907–0.953 / 0.445–0.456   | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | k=2              | 2.24× · slower<br>1–1.03 / 0.447–0.465       | 2.21× · slower<br>0.99–1 / 0.445–0.456        | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | k=4              | 1.84× · slower<br>0.82–0.848 / 0.447–0.465   | 1.83× · slower<br>0.82–0.828 / 0.445–0.456    | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | prim     | k=8              | 1.78× · slower<br>0.797–0.818 / 0.447–0.465  | 1.78× · slower<br>0.799–0.835 / 0.445–0.456   | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_33_1000.txt   | kruskal  | indexed          | 1.03× · indist.<br>0.216–0.246 / 0.213–0.223 | 0.996× · indist.<br>0.218–0.243 / 0.219–0.224 | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_33_1000.txt   | kruskal  | object           | 1.39× · slower<br>0.296–0.307 / 0.213–0.223  | 1.37× · slower<br>0.291–0.306 / 0.219–0.224   | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_33_1000.txt   | kruskal  | struct-of-arrays | 1.37× · slower<br>0.288–0.302 / 0.213–0.223  | 1.33× · slower<br>0.286–0.3 / 0.219–0.224     | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_49_10000.txt  | prim     | binary           | 1.88× · slower<br>12.1–14.2 / 6.4–7.7        | 1.85× · slower<br>11.4–12.6 / 6.21–6.44       | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | k=2              | 2.07× · slower<br>13.5–17.7 / 6.4–7.7        | 2.06× · slower<br>12.5–14 / 6.21–6.44         | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | k=4              | 1.66× · slower<br>10.5–12.9 / 6.4–7.7        | 1.65× · slower<br>10.1–11.7 / 6.21–6.44       | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | prim     | k=8              | 1.7× · slower<br>10.4–12.7 / 6.4–7.7         | 1.65× · slower<br>9.9–11.6 / 6.21–6.44        | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_49_10000.txt  | kruskal  | indexed          | 0.993× · indist.<br>2.92–3.01 / 2.97–3.06    | 0.994× · indist.<br>2.83–2.85 / 2.83–2.91     | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_49_10000.txt  | kruskal  | object           | 1.34× · slower<br>3.98–4.07 / 2.97–3.06      | 1.31× · slower<br>3.73–3.8 / 2.83–2.91        | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_49_10000.txt  | kruskal  | struct-of-arrays | 1.26× · slower<br>3.73–3.89 / 2.97–3.06      | 1.26× · slower<br>3.56–3.66 / 2.83–2.91       | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_57_40000.txt  | prim     | binary           | 2.22× · slower<br>66.6–79.1 / 31.8–34        | 2.01× · slower<br>60.4–71.5 / 30–31.5         | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | k=2              | 2.46× · slower<br>75.2–84.1 / 31.8–34        | 2.2× · slower<br>66.2–74.2 / 30–31.5          | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | k=4              | 1.94× · slower<br>55.3–64.9 / 31.8–34        | 1.76× · slower<br>52.7–55.7 / 30–31.5         | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | prim     | k=8              | 1.76× · slower<br>56.1–62.9 / 31.8–34        | 1.7× · slower<br>52.2–52.8 / 30–31.5          | slower                                                             | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_57_40000.txt  | kruskal  | indexed          | 0.987× · indist.<br>13.4–13.6 / 13.6–13.9    | 0.986× · indist.<br>13–13.4 / 13.1–13.5       | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_57_40000.txt  | kruskal  | object           | 1.39× · slower<br>18.1–19.5 / 13.6–13.9      | 1.31× · slower<br>17–18.2 / 13.1–13.5         | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_57_40000.txt  | kruskal  | struct-of-arrays | 1.24× · slower<br>17–17.3 / 13.6–13.9        | 1.27× · slower<br>16.2–17.6 / 13.1–13.5       | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_65_100000.txt | prim     | binary           | 2.58× · slower<br>235–303 / 93.7–112         | 2.28× · indist.<br>198–285 / 88.3–116         | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable. | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | k=2              | 2.77× · indist.<br>292–709 / 93.7–112        | 2.43× · slower<br>218–298 / 88.3–116          | unstable<br>Run 1 was indistinguishable. Run 2 was knotkit-slower. | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | k=4              | 2.16× · indist.<br>228–551 / 93.7–112        | 2.03× · indist.<br>169–238 / 88.3–116         | indist.                                                            | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | prim     | k=8              | 2× · slower<br>194–227 / 93.7–112            | 1.9× · indist.<br>166–251 / 88.3–116          | unstable<br>Run 1 was knotkit-slower. Run 2 was indistinguishable. | sort a fixed array once (outside)<br>Route to Array.prototype.sort with a comparator.                             |
| input_random_65_100000.txt | kruskal  | indexed          | 0.997× · indist.<br>36.1–40.1 / 35.8–38.3    | 0.993× · indist.<br>34.9–35.1 / 35–35.8       | indist.                                                            | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_65_100000.txt | kruskal  | object           | 1.59× · slower<br>58.6–71.8 / 35.8–38.3      | 1.42× · slower<br>49.3–51.2 / 35–35.8         | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |
| input_random_65_100000.txt | kruskal  | struct-of-arrays | 1.35× · slower<br>47.2–55.4 / 35.8–38.3      | 1.27× · slower<br>44.4–45.3 / 35–35.8         | slower                                                             | sort edges by weight before merging them one by one (outside)<br>Route to Array.prototype.sort with a comparator. |

## Boundaries and verdict rules

Node runs native ESM and resolves public Knotkit subpaths with the `@knotkit/source` condition. TypeScript transpilation
runs at module load. This avoids the export getters added by the Vite module runner.
[Vitest benchmark guidance](https://vitest.dev/guide/benchmarking#module-runner-overhead)

1. Every pair uses the same caller-side emit closure or comparator. Intrinsic library work such as graph normalization,
   reverse adjacency, or priority-queue tuple creation remains in its own timer.
2. Road builds a graph from parsed columns, then runs one Dijkstra search per query sample. One-source checks all
   distances. To-target checks the target cost and verifies the recovered path endpoints before timing.
3. Window builds end after the first full window's emit. Subsequent windows continue over that same state. Both rows run
   the same scan and hand Vitest the elapsed time for the requested phase. In median, scan-level NaN checks occur during
   build on both sides. Sort-each-window serves as an oracle on the narrow widths. Rule 6 excludes it from scoring
   because it copies each window before sorting. Wide widths retain the existing exclusion.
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
| road-network           |  20.57 s |  22.47 s |
| sliding-window-minimum |  11.52 s |  12.39 s |
| sliding-window-median  |  41.42 s |  40.08 s |
| mst                    | 140.91 s | 112.69 s |

Across 190 phase comparisons, the largest relative ratio change was 113.0%. 30 single-run verdicts differed and 9 ratios
exceeded 35%. These diagnostics include measurements excluded by the capability probe.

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

[`problems/mst/src/baseline-heap-union-find.ts`, lines 5–61](../../../../../problems/mst/src/baseline-heap-union-find.ts#L5-L61)

```ts
export const baselineHeap: PrimOptions['priorityQueue'] = (compare, entries) => {
  const heap = Array.from(entries ?? [], ([key, vertex]): [number, number] => [key, vertex])
  const positions: number[] = []

  function swap(left: number, right: number): void {
    const entry = heap[left]
    heap[left] = heap[right]
    heap[right] = entry
    positions[heap[left][1]] = left
    positions[entry[1]] = right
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

  for (let slot = 0; slot < heap.length; slot++) {
    positions[heap[slot][1]] = slot
  }
  for (let slot = (heap.length >> 1) - 1; slot >= 0; slot--) {
    siftDown(slot)
  }

  return {
    get size() {
      return heap.length
    },
    keyOf: (vertex) => heap[positions[vertex]][0],
    updateKey: (key, vertex) => {
      let slot = positions[vertex]
      heap[slot][0] = key
      for (let parent = (slot - 1) >> 1; slot > 0; parent = (slot - 1) >> 1) {
        if (compare(heap[parent][0], key) <= 0) {
          break
        }
        swap(slot, parent)
        slot = parent
      }
    },
    popEntry: () => {
      const first = heap[0]
      swap(0, heap.length - 1)
      heap.pop()
      siftDown(0)
      return first
    },
  }
}
```

### Dense union-find

[`problems/mst/src/baseline-heap-union-find.ts`, lines 63–99](../../../../../problems/mst/src/baseline-heap-union-find.ts#L63-L99)

```ts
type SizedComponents = ReturnType<KruskalOptions['disjointSet']> & { readonly size: number }

/** Dense union-find with union by size and path compression by halving. */
export function baselineUnionFind(size: number): SizedComponents {
  const parent = new Int32Array(size)
  const sizes = new Int32Array(size).fill(1)
  for (let id = 0; id < size; id++) {
    parent[id] = id
  }

  function find(id: number): number {
    while (id !== parent[id]) {
      parent[id] = parent[parent[id]]
      id = parent[id]
    }
    return id
  }

  return {
    size,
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
      return true
    },
  }
}
```

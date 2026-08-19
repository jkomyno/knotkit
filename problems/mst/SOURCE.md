# Fixture provenance

The 68 graphs in `fixtures/` and their 68 expected minimum-spanning-tree weights are vendored verbatim from the **`test/`** directory of [`jkomyno/algorithms-hw1`](https://github.com/jkomyno/algorithms-hw1), the C++ repository this problem package ports. Fetched from the `master` branch on 2026-08-19; 23 890 338 bytes of inputs and 604 bytes of expected weights, byte-identical to upstream.

Upstream is MIT licensed, as is this repository.

## Which upstream directory

Vendored from `test/`, **not** from `datasets/`. Both directories hold 68 similarly-named graphs across the same size ladder, but they are _different graph sets_:

|                      | `test/` (vendored here)                              | `datasets/` (not vendored) |
| -------------------- | ---------------------------------------------------- | -------------------------- |
| Inputs               | 68                                                   | 68                         |
| Expected outputs     | 68 single-integer files                              | none                       |
| `…_1_10` / `…_01_10` | 10 edges incl. the self-loop `2 2 2795`, MST `-7430` | 9-edge path, MST `29316`   |

`datasets/` ships no expected weights at all — its ground truth survives only as an `output` column inside the archived benchmark CSVs under `benchmark/`. `test/` pairs every input with its expected weight in one consistent index format, which makes the vendored set self-checking.

**Anyone refreshing these fixtures must pull from upstream `test/`.** Re-vendoring both halves from `datasets/` would produce a suite that is internally consistent and silently checking the wrong graphs. `__tests__/dataset/conformance.test.ts` carries a provenance guard pinned to `input_random_1_10.txt` (10 edges, weight `-7430`) that fires on exactly that mistake.

## File format

`input_random_<index>_<vertexCount>.txt`:

```text
n m
u v w      (repeated m times)
```

`n` is the vertex count, `m` the edge count. Each of the following `m` lines is one undirected edge between 1-based vertices `u` and `v` with a signed integer weight `w`. Self-loops (`u === v`) and parallel edges both occur in the data and are meaningful — the expected weights were computed with them present, so the parser preserves both.

`output_random_<index>_<vertexCount>.txt` holds a single signed integer: the exact total weight of a minimum spanning tree of the paired input.

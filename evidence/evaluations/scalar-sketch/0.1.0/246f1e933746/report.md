# `knotkit/scalar-sketch` 0.1.0 evaluation

Source revision `246f1e933746` (Git HEAD `246f1e933746185abf85fbb0cd007e5191a221fe`).

## Measured accuracy

Dataset `deterministic-mixed-v1`, seed 7, case input size 256, timing batch size 32. Accuracy uses one deterministic measurement per scalar case and reports the maximum across string, bytes, uint32, uint64. Sample size counts accuracy queries or estimates per scalar case. Seven measured timing repetitions per operation do not increase the accuracy sample size.

- bun: Bun 1.4.4, JavaScriptCore, Darwin 23.4.0 arm64, Apple M1 Pro, 10 logical cores.
- webview: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko), Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko), Darwin 23.4.0 arm64, Apple M1 Pro, 10 logical cores.

Accuracy wall time sums case execution for Knotkit and the baseline, including setup and excluding bundling and timing samples.

- bun: 323.738 ms.
- webview: 383.000 ms.

| Family | Runtime | Metric | Target maximum | Measured | False positives / absent queries | Sample size per scalar case | Configuration | Accuracy workload | Target result |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- | --- | --- |
| count-min-sketch | bun | normalized-overestimate | 0.02 | 0 | — | 32 | `epsilon=0.01,confidence=0.99,width=512,depth=5` | 32 frequency queries after eight unit updates per key; maximum overestimate divided by 256 | Met |
| count-min-sketch | webview | normalized-overestimate | 0.02 | 0 | — | 32 | `epsilon=0.01,confidence=0.99,width=512,depth=5` | 32 frequency queries after eight unit updates per key; maximum overestimate divided by 256 | Met |
| hyperloglog | bun | relative-error | 0.12 | 0.026502399190302395 | — | 1 | `precision=10,registerCount=1024` | single-sample observation of cardinality after 256 distinct updates | Met |
| hyperloglog | webview | relative-error | 0.12 | 0.026502399190302395 | — | 1 | `precision=10,registerCount=1024` | single-sample observation of cardinality after 256 distinct updates | Met |
| minhash | bun | absolute-error | 0.18 | 0.0390625 | — | 1 | `signatureSize=128` | single-sample observation of Jaccard similarity for two 192-element sets sharing 128 elements | Met |
| minhash | webview | absolute-error | 0.18 | 0.0390625 | — | 1 | `signatureSize=128` | single-sample observation of Jaccard similarity for two 192-element sets sharing 128 elements | Met |
| split-block-bloom-filter | bun | false-positive-rate | 0.03 | 0.001708984375 | 7 / 4096 | 4096 | `expectedEntries=256,targetFalsePositiveProbability=0.01` | 256 inserted values and 4096 known-absent queries starting at stream offset 10000 | Met |
| split-block-bloom-filter | webview | false-positive-rate | 0.03 | 0.001708984375 | 7 / 4096 | 4096 | `expectedEntries=256,targetFalsePositiveProbability=0.01` | 256 inserted values and 4096 known-absent queries starting at stream offset 10000 | Met |

### Baseline accuracy target misses

- **MISSED TARGET** `bloom-filters@3.0.4`, `hyperloglog/bytes/default-v1` on bun: measured relative-error 0.5058525524018918 against 0.12 with sample size 1. See `raw/bun.json#hyperloglog/bytes/default-v1|bloom-filters|query`.
- **MISSED TARGET** `bloom-filters@3.0.4`, `hyperloglog/bytes/default-v1` on webview: measured relative-error 0.5058525524018918 against 0.12 with sample size 1. See `raw/webview.json#hyperloglog/bytes/default-v1|bloom-filters|query`.
- **MISSED TARGET** `bloom-filters@3.0.4`, `hyperloglog/string/default-v1` on bun: measured relative-error 0.5234931543121032 against 0.12 with sample size 1. See `raw/bun.json#hyperloglog/string/default-v1|bloom-filters|query`.
- **MISSED TARGET** `bloom-filters@3.0.4`, `hyperloglog/string/default-v1` on webview: measured relative-error 0.5234931543121032 against 0.12 with sample size 1. See `raw/webview.json#hyperloglog/string/default-v1|bloom-filters|query`.
- **MISSED TARGET** `bloom-filters@3.0.4`, `hyperloglog/uint32/default-v1` on bun: measured relative-error 0.5058525524018918 against 0.12 with sample size 1. See `raw/bun.json#hyperloglog/uint32/default-v1|bloom-filters|query`.
- **MISSED TARGET** `bloom-filters@3.0.4`, `hyperloglog/uint32/default-v1` on webview: measured relative-error 0.5058525524018918 against 0.12 with sample size 1. See `raw/webview.json#hyperloglog/uint32/default-v1|bloom-filters|query`.
- **MISSED TARGET** `bloom-filters@3.0.4`, `hyperloglog/uint64/default-v1` on bun: measured relative-error 0.5234931543121032 against 0.12 with sample size 1. See `raw/bun.json#hyperloglog/uint64/default-v1|bloom-filters|query`.
- **MISSED TARGET** `bloom-filters@3.0.4`, `hyperloglog/uint64/default-v1` on webview: measured relative-error 0.5234931543121032 against 0.12 with sample size 1. See `raw/webview.json#hyperloglog/uint64/default-v1|bloom-filters|query`.

Accuracy values apply to the workloads and environments above. The targets are acceptance criteria for these cases.

## Protocol

- Ten warmup repetitions and seven measured repetitions per operation.
- Each sample uses 64 invocations for batched update/query, 512 for scalar operations, and 16 for MinHash construction, then reports nanoseconds per underlying operation.
- Fresh Bun process or Bun.WebView page per runtime pass; a pinned xorshift32 schedule randomizes contender order by case.
- Update boundaries include scalar adaptation and hashing for both implementations. Bloom membership and Count-Min frequency queries do too; HyperLogLog cardinality and MinHash similarity queries operate on precomputed sketch state.
- Values are medians in nanoseconds per operation; uncertainty is median absolute deviation (MAD).
- The materiality floor is 10%; overlapping noise suppresses comparative statements.
- A comparative statement requires both implementations to repeat within the larger of 35% or four times their observed relative MAD, preserve the same winner, and independently clear the 10% materiality and two-MAD noise gates in both runs. Other cells remain in raw data but are claim-suppressed.
- Heap deltas are unavailable for claim use; exact logical state and byte artifacts are recorded separately.
- Serialized bytes are not like-for-like: Knotkit records canonical binary v1, while `bloom-filters` records UTF-8 JSON from `saveAsJSON()`.
- Bundle bytes are not like-for-like: Knotkit bundles workspace source through `@knotkit/source`, while `bloom-filters` bundles selected published distribution modules. Neither byte column supports an efficiency claim.

## Admitted results

| Case | Runtime | Implementation | Operation | Median ns/op | MAD | Accuracy | State bytes | Serialized bytes | Bundle bytes |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| count-min-sketch/bytes/default-v1 | bun | bloom-filters | construction | 11458.98 | 345.30 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/bytes/default-v1 | bun | knotkit | construction | 3185.71 | 162.44 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/bytes/default-v1 | bun | knotkit | merge | 4344.48 | 6.27 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/bytes/default-v1 | bun | bloom-filters | query | 1261.49 | 17.03 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/bytes/default-v1 | bun | knotkit | query | 1576.68 | 16.97 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/bytes/default-v1 | bun | knotkit | reduce | 4616.29 | 94.65 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/bytes/default-v1 | bun | knotkit | restore | 7793.46 | 346.92 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/bytes/default-v1 | bun | knotkit | serialize | 5521.40 | 444.90 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/bytes/default-v1 | bun | bloom-filters | update | 1268.64 | 12.23 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/bytes/default-v1 | bun | knotkit | update | 1553.34 | 17.03 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/bytes/default-v1 | webview | bloom-filters | construction | 11718.75 | 1953.13 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/bytes/default-v1 | webview | knotkit | construction | 3906.25 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/bytes/default-v1 | webview | knotkit | merge | 3906.25 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/bytes/default-v1 | webview | bloom-filters | query | 1953.12 | 488.28 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/bytes/default-v1 | webview | knotkit | query | 1953.12 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/bytes/default-v1 | webview | knotkit | reduce | 3906.25 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/bytes/default-v1 | webview | knotkit | restore | 9765.63 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/bytes/default-v1 | webview | knotkit | serialize | 3906.25 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/bytes/default-v1 | webview | bloom-filters | update | 1953.12 | 488.28 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/bytes/default-v1 | webview | knotkit | update | 1953.13 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/string/default-v1 | bun | bloom-filters | construction | 11194.50 | 1005.04 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/string/default-v1 | bun | knotkit | construction | 2991.70 | 60.06 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/string/default-v1 | bun | knotkit | merge | 4634.60 | 151.53 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/string/default-v1 | bun | bloom-filters | query | 1844.52 | 122.27 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/string/default-v1 | bun | knotkit | query | 11610.96 | 177.94 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/string/default-v1 | bun | knotkit | reduce | 4767.66 | 107.67 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/string/default-v1 | bun | knotkit | restore | 7992.84 | 593.34 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/string/default-v1 | bun | knotkit | serialize | 5073.89 | 139.97 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/string/default-v1 | bun | bloom-filters | update | 1833.29 | 22.48 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/string/default-v1 | bun | knotkit | update | 11410.22 | 606.85 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/string/default-v1 | webview | bloom-filters | construction | 11718.75 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/string/default-v1 | webview | knotkit | construction | 5859.38 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/string/default-v1 | webview | knotkit | merge | 3906.25 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/string/default-v1 | webview | bloom-filters | query | 2929.69 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/string/default-v1 | webview | knotkit | query | 13183.59 | 976.56 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/string/default-v1 | webview | knotkit | reduce | 3906.25 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/string/default-v1 | webview | knotkit | restore | 9765.63 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/string/default-v1 | webview | knotkit | serialize | 5859.38 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/string/default-v1 | webview | bloom-filters | update | 2929.69 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/string/default-v1 | webview | knotkit | update | 13183.59 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint32/default-v1 | bun | bloom-filters | construction | 11736.25 | 302.57 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint32/default-v1 | bun | knotkit | construction | 2816.81 | 55.99 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint32/default-v1 | bun | knotkit | merge | 4369.63 | 26.53 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint32/default-v1 | bun | bloom-filters | query | 1280.42 | 17.84 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint32/default-v1 | bun | knotkit | query | 1585.49 | 8.52 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint32/default-v1 | bun | knotkit | reduce | 4617.84 | 32.63 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint32/default-v1 | bun | knotkit | restore | 7752.77 | 379.39 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint32/default-v1 | bun | knotkit | serialize | 5544.27 | 525.07 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint32/default-v1 | bun | bloom-filters | update | 1250.98 | 13.49 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint32/default-v1 | bun | knotkit | update | 1596.13 | 24.17 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint32/default-v1 | webview | bloom-filters | construction | 11718.75 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint32/default-v1 | webview | knotkit | construction | 3906.25 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint32/default-v1 | webview | knotkit | merge | 3906.25 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint32/default-v1 | webview | bloom-filters | query | 1953.13 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint32/default-v1 | webview | knotkit | query | 1953.13 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint32/default-v1 | webview | knotkit | reduce | 3906.25 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint32/default-v1 | webview | knotkit | restore | 9765.63 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint32/default-v1 | webview | knotkit | serialize | 3906.25 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint32/default-v1 | webview | bloom-filters | update | 1953.12 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint32/default-v1 | webview | knotkit | update | 1953.13 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint64/default-v1 | bun | bloom-filters | construction | 11542.24 | 411.87 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint64/default-v1 | bun | knotkit | construction | 3092.45 | 269.61 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint64/default-v1 | bun | knotkit | merge | 4488.12 | 122.32 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint64/default-v1 | bun | bloom-filters | query | 1350.00 | 47.34 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint64/default-v1 | bun | knotkit | query | 2857.85 | 13.37 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint64/default-v1 | bun | knotkit | reduce | 4575.36 | 95.62 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint64/default-v1 | bun | knotkit | restore | 7660.07 | 528.73 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint64/default-v1 | bun | knotkit | serialize | 5183.68 | 254.64 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint64/default-v1 | bun | bloom-filters | update | 1365.05 | 23.66 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint64/default-v1 | bun | knotkit | update | 2973.41 | 109.86 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint64/default-v1 | webview | bloom-filters | construction | 11718.75 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint64/default-v1 | webview | knotkit | construction | 3906.25 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint64/default-v1 | webview | knotkit | merge | 3906.25 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint64/default-v1 | webview | bloom-filters | query | 1953.13 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint64/default-v1 | webview | knotkit | query | 3906.25 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint64/default-v1 | webview | knotkit | reduce | 3906.25 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint64/default-v1 | webview | knotkit | restore | 9765.63 | 0.00 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint64/default-v1 | webview | knotkit | serialize | 5859.38 | 1953.13 | 0 | 10240 | 10320 | 178439 |
| count-min-sketch/uint64/default-v1 | webview | bloom-filters | update | 1953.13 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint64/default-v1 | webview | knotkit | update | 3906.25 | 0.00 | 0 | 10240 | 10320 | 178439 |
| hyperloglog/bytes/default-v1 | bun | knotkit | construction | 478.11 | 5.29 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/bytes/default-v1 | bun | knotkit | merge | 779.13 | 19.04 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/bytes/default-v1 | bun | knotkit | query | 10.46 | 0.02 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/bytes/default-v1 | bun | knotkit | reduce | 880.78 | 13.10 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/bytes/default-v1 | bun | knotkit | restore | 2406.57 | 71.61 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/bytes/default-v1 | bun | knotkit | serialize | 725.67 | 85.12 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/bytes/default-v1 | bun | knotkit | update | 288.37 | 3.87 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/bytes/default-v1 | webview | knotkit | construction | 1953.13 | 0.00 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/bytes/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/bytes/default-v1 | webview | knotkit | query | 0.00 | 0.00 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/bytes/default-v1 | webview | knotkit | reduce | 0.00 | 0.00 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/bytes/default-v1 | webview | knotkit | restore | 3906.25 | 0.00 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/bytes/default-v1 | webview | knotkit | serialize | 0.00 | 0.00 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/bytes/default-v1 | webview | knotkit | update | 488.28 | 0.00 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/string/default-v1 | bun | knotkit | construction | 609.95 | 63.31 | 0.008298553943914766 | 1024 | 1096 | 178439 |
| hyperloglog/string/default-v1 | bun | knotkit | merge | 782.06 | 4.96 | 0.008298553943914766 | 1024 | 1096 | 178439 |
| hyperloglog/string/default-v1 | bun | knotkit | query | 15.52 | 0.06 | 0.008298553943914766 | 1024 | 1096 | 178439 |
| hyperloglog/string/default-v1 | bun | knotkit | reduce | 920.90 | 22.62 | 0.008298553943914766 | 1024 | 1096 | 178439 |
| hyperloglog/string/default-v1 | bun | knotkit | restore | 2777.75 | 273.68 | 0.008298553943914766 | 1024 | 1096 | 178439 |
| hyperloglog/string/default-v1 | bun | knotkit | serialize | 906.82 | 30.93 | 0.008298553943914766 | 1024 | 1096 | 178439 |
| hyperloglog/string/default-v1 | bun | knotkit | update | 2060.14 | 97.37 | 0.008298553943914766 | 1024 | 1096 | 178439 |
| hyperloglog/string/default-v1 | webview | knotkit | construction | 1953.12 | 0.00 | 0.008298553943914766 | 1024 | 1096 | 178439 |
| hyperloglog/string/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.008298553943914766 | 1024 | 1096 | 178439 |
| hyperloglog/string/default-v1 | webview | knotkit | query | 0.00 | 0.00 | 0.008298553943914766 | 1024 | 1096 | 178439 |
| hyperloglog/string/default-v1 | webview | knotkit | reduce | 1953.13 | 0.00 | 0.008298553943914766 | 1024 | 1096 | 178439 |
| hyperloglog/string/default-v1 | webview | knotkit | restore | 3906.25 | 0.00 | 0.008298553943914766 | 1024 | 1096 | 178439 |
| hyperloglog/string/default-v1 | webview | knotkit | serialize | 1953.12 | 0.00 | 0.008298553943914766 | 1024 | 1096 | 178439 |
| hyperloglog/string/default-v1 | webview | knotkit | update | 2441.41 | 0.00 | 0.008298553943914766 | 1024 | 1096 | 178439 |
| hyperloglog/uint32/default-v1 | bun | knotkit | construction | 496.50 | 9.77 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/uint32/default-v1 | bun | knotkit | merge | 750.73 | 3.91 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/uint32/default-v1 | bun | knotkit | query | 11.21 | 0.02 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/uint32/default-v1 | bun | knotkit | reduce | 878.58 | 4.72 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/uint32/default-v1 | bun | knotkit | restore | 2586.91 | 70.80 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/uint32/default-v1 | bun | knotkit | serialize | 646.40 | 23.92 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/uint32/default-v1 | bun | knotkit | update | 310.42 | 3.30 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/uint32/default-v1 | webview | knotkit | construction | 1953.12 | 0.00 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/uint32/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/uint32/default-v1 | webview | knotkit | query | 0.00 | 0.00 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/uint32/default-v1 | webview | knotkit | reduce | 1953.12 | 0.00 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/uint32/default-v1 | webview | knotkit | restore | 3906.25 | 0.00 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/uint32/default-v1 | webview | knotkit | serialize | 1953.13 | 0.00 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/uint32/default-v1 | webview | knotkit | update | 488.28 | 0.00 | 0.026502399190302395 | 1024 | 1096 | 178439 |
| hyperloglog/uint64/default-v1 | bun | knotkit | construction | 512.29 | 17.66 | 0.002471821915268846 | 1024 | 1096 | 178439 |
| hyperloglog/uint64/default-v1 | bun | knotkit | merge | 754.64 | 6.67 | 0.002471821915268846 | 1024 | 1096 | 178439 |
| hyperloglog/uint64/default-v1 | bun | knotkit | query | 11.47 | 0.02 | 0.002471821915268846 | 1024 | 1096 | 178439 |
| hyperloglog/uint64/default-v1 | bun | knotkit | reduce | 864.91 | 22.13 | 0.002471821915268846 | 1024 | 1096 | 178439 |
| hyperloglog/uint64/default-v1 | bun | knotkit | restore | 2554.36 | 54.85 | 0.002471821915268846 | 1024 | 1096 | 178439 |
| hyperloglog/uint64/default-v1 | bun | knotkit | serialize | 755.62 | 34.75 | 0.002471821915268846 | 1024 | 1096 | 178439 |
| hyperloglog/uint64/default-v1 | bun | knotkit | update | 576.17 | 21.04 | 0.002471821915268846 | 1024 | 1096 | 178439 |
| hyperloglog/uint64/default-v1 | webview | knotkit | construction | 1953.12 | 0.00 | 0.002471821915268846 | 1024 | 1096 | 178439 |
| hyperloglog/uint64/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.002471821915268846 | 1024 | 1096 | 178439 |
| hyperloglog/uint64/default-v1 | webview | knotkit | query | 0.00 | 0.00 | 0.002471821915268846 | 1024 | 1096 | 178439 |
| hyperloglog/uint64/default-v1 | webview | knotkit | reduce | 1953.13 | 0.00 | 0.002471821915268846 | 1024 | 1096 | 178439 |
| hyperloglog/uint64/default-v1 | webview | knotkit | restore | 3906.25 | 1953.13 | 0.002471821915268846 | 1024 | 1096 | 178439 |
| hyperloglog/uint64/default-v1 | webview | knotkit | serialize | 1953.12 | 0.00 | 0.002471821915268846 | 1024 | 1096 | 178439 |
| hyperloglog/uint64/default-v1 | webview | knotkit | update | 488.28 | 0.00 | 0.002471821915268846 | 1024 | 1096 | 178439 |
| minhash/bytes/default-v1 | bun | knotkit | construction | 39362.00 | 1127.56 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/bytes/default-v1 | bun | knotkit | merge | 307.54 | 14.49 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/bytes/default-v1 | bun | knotkit | query | 268.15 | 3.30 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/bytes/default-v1 | bun | knotkit | reduce | 225.67 | 1.22 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/bytes/default-v1 | bun | knotkit | restore | 45384.77 | 606.85 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/bytes/default-v1 | bun | knotkit | serialize | 1124.11 | 16.03 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/bytes/default-v1 | bun | knotkit | update | 44977.68 | 610.56 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/bytes/default-v1 | webview | knotkit | construction | 62500.00 | 0.00 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/bytes/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/bytes/default-v1 | webview | knotkit | query | 488.28 | 0.00 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/bytes/default-v1 | webview | knotkit | reduce | 0.00 | 0.00 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/bytes/default-v1 | webview | knotkit | restore | 87890.63 | 1953.13 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/bytes/default-v1 | webview | knotkit | serialize | 1953.13 | 0.00 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/bytes/default-v1 | webview | knotkit | update | 40527.34 | 0.00 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/string/default-v1 | bun | knotkit | construction | 38661.44 | 359.37 | 0.0234375 | 1024 | 1096 | 178439 |
| minhash/string/default-v1 | bun | knotkit | merge | 310.22 | 6.02 | 0.0234375 | 1024 | 1096 | 178439 |
| minhash/string/default-v1 | bun | knotkit | query | 288.90 | 2.48 | 0.0234375 | 1024 | 1096 | 178439 |
| minhash/string/default-v1 | bun | knotkit | reduce | 267.66 | 15.95 | 0.0234375 | 1024 | 1096 | 178439 |
| minhash/string/default-v1 | bun | knotkit | restore | 43425.21 | 571.04 | 0.0234375 | 1024 | 1096 | 178439 |
| minhash/string/default-v1 | bun | knotkit | serialize | 1166.02 | 35.89 | 0.0234375 | 1024 | 1096 | 178439 |
| minhash/string/default-v1 | bun | knotkit | update | 300643.35 | 2123.19 | 0.0234375 | 1024 | 1096 | 178439 |
| minhash/string/default-v1 | webview | knotkit | construction | 62500.00 | 0.00 | 0.0234375 | 1024 | 1096 | 178439 |
| minhash/string/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.0234375 | 1024 | 1096 | 178439 |
| minhash/string/default-v1 | webview | knotkit | query | 488.28 | 0.00 | 0.0234375 | 1024 | 1096 | 178439 |
| minhash/string/default-v1 | webview | knotkit | reduce | 0.00 | 0.00 | 0.0234375 | 1024 | 1096 | 178439 |
| minhash/string/default-v1 | webview | knotkit | restore | 83984.37 | 1953.13 | 0.0234375 | 1024 | 1096 | 178439 |
| minhash/string/default-v1 | webview | knotkit | serialize | 1953.12 | 0.00 | 0.0234375 | 1024 | 1096 | 178439 |
| minhash/string/default-v1 | webview | knotkit | update | 329101.56 | 1953.13 | 0.0234375 | 1024 | 1096 | 178439 |
| minhash/uint32/default-v1 | bun | knotkit | construction | 39481.75 | 1221.37 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/uint32/default-v1 | bun | knotkit | merge | 284.42 | 0.98 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/uint32/default-v1 | bun | knotkit | query | 264.26 | 2.60 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/uint32/default-v1 | bun | knotkit | reduce | 225.59 | 16.36 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/uint32/default-v1 | bun | knotkit | restore | 44801.35 | 182.78 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/uint32/default-v1 | bun | knotkit | serialize | 1069.58 | 42.07 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/uint32/default-v1 | bun | knotkit | update | 47731.14 | 323.49 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/uint32/default-v1 | webview | knotkit | construction | 125000.00 | 0.00 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/uint32/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/uint32/default-v1 | webview | knotkit | query | 488.28 | 0.00 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/uint32/default-v1 | webview | knotkit | reduce | 0.00 | 0.00 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/uint32/default-v1 | webview | knotkit | restore | 83984.38 | 0.00 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/uint32/default-v1 | webview | knotkit | serialize | 1953.13 | 0.00 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/uint32/default-v1 | webview | knotkit | update | 47851.56 | 0.00 | 0.015625 | 1024 | 1096 | 178439 |
| minhash/uint64/default-v1 | bun | knotkit | construction | 38304.69 | 406.25 | 0.0390625 | 1024 | 1096 | 178439 |
| minhash/uint64/default-v1 | bun | knotkit | merge | 304.93 | 9.52 | 0.0390625 | 1024 | 1096 | 178439 |
| minhash/uint64/default-v1 | bun | knotkit | query | 288.09 | 7.37 | 0.0390625 | 1024 | 1096 | 178439 |
| minhash/uint64/default-v1 | bun | knotkit | reduce | 224.20 | 1.71 | 0.0390625 | 1024 | 1096 | 178439 |
| minhash/uint64/default-v1 | bun | knotkit | restore | 46049.56 | 1810.55 | 0.0390625 | 1024 | 1096 | 178439 |
| minhash/uint64/default-v1 | bun | knotkit | serialize | 1103.84 | 57.21 | 0.0390625 | 1024 | 1096 | 178439 |
| minhash/uint64/default-v1 | bun | knotkit | update | 62210.45 | 383.93 | 0.0390625 | 1024 | 1096 | 178439 |
| minhash/uint64/default-v1 | webview | knotkit | construction | 62500.00 | 0.00 | 0.0390625 | 1024 | 1096 | 178439 |
| minhash/uint64/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.0390625 | 1024 | 1096 | 178439 |
| minhash/uint64/default-v1 | webview | knotkit | query | 488.28 | 0.00 | 0.0390625 | 1024 | 1096 | 178439 |
| minhash/uint64/default-v1 | webview | knotkit | reduce | 0.00 | 0.00 | 0.0390625 | 1024 | 1096 | 178439 |
| minhash/uint64/default-v1 | webview | knotkit | restore | 91796.88 | 1953.13 | 0.0390625 | 1024 | 1096 | 178439 |
| minhash/uint64/default-v1 | webview | knotkit | serialize | 1953.12 | 1953.12 | 0.0390625 | 1024 | 1096 | 178439 |
| minhash/uint64/default-v1 | webview | knotkit | update | 99609.38 | 1464.84 | 0.0390625 | 1024 | 1096 | 178439 |
| split-block-bloom-filter/bytes/default-v1 | bun | bloom-filters | construction | 7243.73 | 372.07 | 0.0087890625 | 307 | 508 | 147296 |
| split-block-bloom-filter/bytes/default-v1 | bun | knotkit | construction | 1076.58 | 29.62 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/bytes/default-v1 | bun | knotkit | merge | 148.76 | 2.20 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/bytes/default-v1 | bun | bloom-filters | query | 1443.93 | 80.08 | 0.0087890625 | 307 | 508 | 147296 |
| split-block-bloom-filter/bytes/default-v1 | bun | knotkit | query | 303.43 | 6.90 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/bytes/default-v1 | bun | knotkit | reduce | 303.30 | 4.15 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/bytes/default-v1 | bun | knotkit | restore | 2049.07 | 30.19 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/bytes/default-v1 | bun | knotkit | serialize | 1058.67 | 47.85 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/bytes/default-v1 | bun | bloom-filters | update | 1462.50 | 57.78 | 0.0087890625 | 307 | 508 | 147296 |
| split-block-bloom-filter/bytes/default-v1 | bun | knotkit | update | 319.82 | 12.78 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/bytes/default-v1 | webview | bloom-filters | construction | 7812.50 | 0.00 | 0.0087890625 | 307 | 508 | 147296 |
| split-block-bloom-filter/bytes/default-v1 | webview | knotkit | construction | 1953.13 | 0.00 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/bytes/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/bytes/default-v1 | webview | bloom-filters | query | 1953.13 | 0.00 | 0.0087890625 | 307 | 508 | 147296 |
| split-block-bloom-filter/bytes/default-v1 | webview | knotkit | query | 488.28 | 0.00 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/bytes/default-v1 | webview | knotkit | reduce | 0.00 | 0.00 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/bytes/default-v1 | webview | knotkit | restore | 3906.25 | 0.00 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/bytes/default-v1 | webview | knotkit | serialize | 1953.13 | 0.00 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/bytes/default-v1 | webview | bloom-filters | update | 1953.13 | 0.00 | 0.0087890625 | 307 | 508 | 147296 |
| split-block-bloom-filter/bytes/default-v1 | webview | knotkit | update | 488.28 | 0.00 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/string/default-v1 | bun | bloom-filters | construction | 7726.97 | 314.45 | 0.01318359375 | 307 | 508 | 147296 |
| split-block-bloom-filter/string/default-v1 | bun | knotkit | construction | 1330.73 | 30.84 | 0.00146484375 | 512 | 592 | 178439 |
| split-block-bloom-filter/string/default-v1 | bun | knotkit | merge | 186.36 | 17.25 | 0.00146484375 | 512 | 592 | 178439 |
| split-block-bloom-filter/string/default-v1 | bun | bloom-filters | query | 1818.46 | 91.33 | 0.01318359375 | 307 | 508 | 147296 |
| split-block-bloom-filter/string/default-v1 | bun | knotkit | query | 2151.23 | 95.28 | 0.00146484375 | 512 | 592 | 178439 |
| split-block-bloom-filter/string/default-v1 | bun | knotkit | reduce | 354.49 | 29.13 | 0.00146484375 | 512 | 592 | 178439 |
| split-block-bloom-filter/string/default-v1 | bun | knotkit | restore | 2458.82 | 128.58 | 0.00146484375 | 512 | 592 | 178439 |
| split-block-bloom-filter/string/default-v1 | bun | knotkit | serialize | 1103.84 | 40.45 | 0.00146484375 | 512 | 592 | 178439 |
| split-block-bloom-filter/string/default-v1 | bun | bloom-filters | update | 1943.46 | 50.48 | 0.01318359375 | 307 | 508 | 147296 |
| split-block-bloom-filter/string/default-v1 | bun | knotkit | update | 2324.10 | 93.36 | 0.00146484375 | 512 | 592 | 178439 |
| split-block-bloom-filter/string/default-v1 | webview | bloom-filters | construction | 7812.50 | 0.00 | 0.01318359375 | 307 | 508 | 147296 |
| split-block-bloom-filter/string/default-v1 | webview | knotkit | construction | 1953.13 | 0.00 | 0.00146484375 | 512 | 592 | 178439 |
| split-block-bloom-filter/string/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.00146484375 | 512 | 592 | 178439 |
| split-block-bloom-filter/string/default-v1 | webview | bloom-filters | query | 2929.69 | 0.00 | 0.01318359375 | 307 | 508 | 147296 |
| split-block-bloom-filter/string/default-v1 | webview | knotkit | query | 2441.41 | 0.00 | 0.00146484375 | 512 | 592 | 178439 |
| split-block-bloom-filter/string/default-v1 | webview | knotkit | reduce | 0.00 | 0.00 | 0.00146484375 | 512 | 592 | 178439 |
| split-block-bloom-filter/string/default-v1 | webview | knotkit | restore | 3906.25 | 0.00 | 0.00146484375 | 512 | 592 | 178439 |
| split-block-bloom-filter/string/default-v1 | webview | knotkit | serialize | 1953.13 | 0.00 | 0.00146484375 | 512 | 592 | 178439 |
| split-block-bloom-filter/string/default-v1 | webview | bloom-filters | update | 3417.97 | 0.00 | 0.01318359375 | 307 | 508 | 147296 |
| split-block-bloom-filter/string/default-v1 | webview | knotkit | update | 2441.41 | 0.00 | 0.00146484375 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint32/default-v1 | bun | bloom-filters | construction | 7110.52 | 42.64 | 0.0087890625 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint32/default-v1 | bun | knotkit | construction | 1081.05 | 28.89 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint32/default-v1 | bun | knotkit | merge | 152.02 | 3.42 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint32/default-v1 | bun | bloom-filters | query | 1406.13 | 45.53 | 0.0087890625 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint32/default-v1 | bun | knotkit | query | 340.13 | 10.68 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint32/default-v1 | bun | knotkit | reduce | 309.16 | 7.32 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint32/default-v1 | bun | knotkit | restore | 2128.82 | 105.63 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint32/default-v1 | bun | knotkit | serialize | 883.54 | 44.27 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint32/default-v1 | bun | bloom-filters | update | 1412.31 | 39.08 | 0.0087890625 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint32/default-v1 | bun | knotkit | update | 335.53 | 11.37 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint32/default-v1 | webview | bloom-filters | construction | 7812.50 | 0.00 | 0.0087890625 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint32/default-v1 | webview | knotkit | construction | 1953.13 | 0.00 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint32/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint32/default-v1 | webview | bloom-filters | query | 1953.13 | 0.00 | 0.0087890625 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint32/default-v1 | webview | knotkit | query | 488.28 | 0.00 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint32/default-v1 | webview | knotkit | reduce | 0.00 | 0.00 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint32/default-v1 | webview | knotkit | restore | 3906.25 | 0.00 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint32/default-v1 | webview | knotkit | serialize | 1953.13 | 0.00 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint32/default-v1 | webview | bloom-filters | update | 1953.13 | 0.00 | 0.0087890625 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint32/default-v1 | webview | knotkit | update | 488.28 | 0.00 | 0.001220703125 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint64/default-v1 | bun | bloom-filters | construction | 7445.72 | 482.18 | 0.008544921875 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint64/default-v1 | bun | knotkit | construction | 1138.26 | 27.34 | 0.001708984375 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint64/default-v1 | bun | knotkit | merge | 158.12 | 5.13 | 0.001708984375 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint64/default-v1 | bun | bloom-filters | query | 1504.54 | 27.06 | 0.008544921875 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint64/default-v1 | bun | knotkit | query | 841.41 | 141.01 | 0.001708984375 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint64/default-v1 | bun | knotkit | reduce | 301.68 | 6.59 | 0.001708984375 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint64/default-v1 | bun | knotkit | restore | 1977.62 | 133.87 | 0.001708984375 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint64/default-v1 | bun | knotkit | serialize | 913.82 | 28.08 | 0.001708984375 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint64/default-v1 | bun | bloom-filters | update | 1483.60 | 21.06 | 0.008544921875 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint64/default-v1 | bun | knotkit | update | 696.98 | 36.13 | 0.001708984375 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint64/default-v1 | webview | bloom-filters | construction | 7812.50 | 0.00 | 0.008544921875 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint64/default-v1 | webview | knotkit | construction | 1953.12 | 0.00 | 0.001708984375 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint64/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.001708984375 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint64/default-v1 | webview | bloom-filters | query | 1953.13 | 0.00 | 0.008544921875 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint64/default-v1 | webview | knotkit | query | 976.56 | 0.00 | 0.001708984375 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint64/default-v1 | webview | knotkit | reduce | 0.00 | 0.00 | 0.001708984375 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint64/default-v1 | webview | knotkit | restore | 3906.25 | 0.00 | 0.001708984375 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint64/default-v1 | webview | knotkit | serialize | 1953.13 | 1953.13 | 0.001708984375 | 512 | 592 | 178439 |
| split-block-bloom-filter/uint64/default-v1 | webview | bloom-filters | update | 1953.13 | 0.00 | 0.008544921875 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint64/default-v1 | webview | knotkit | update | 976.56 | 0.00 | 0.001708984375 | 512 | 592 | 178439 |

## Material results

No comparison cleared the materiality, within-run noise, and controlled-rerun gates.

## Retained counterevidence

- No material competitor win appeared in this run; raw competitor samples remain retained.
- No material crossover appeared in this run; operation-level raw samples remain retained.

## Baseline limits

- `bloom-filters@3.0.4` is admitted for Bloom, HyperLogLog, and Count-Min with hashing and scalar adaptation inside timed calls.
- Its MinHash factory is contextual because it creates an unseeded numeric-only schedule that cannot match the frozen v1 schedule.
- `bloomfilter@1.1.0`, `hyperloglog-lite@1.0.2`, `faster-count-min-sketch@1.0.2`, and `minhash@0.0.9` are inventory-only candidates; no claim relies on them.

## Reproduction

```bash
bun --bun run --filter knotkit evaluate:bun
bun --bun run --filter knotkit evaluate:webview
bun --bun run --filter knotkit evaluate:report
bun --bun run --filter knotkit evaluate:verify
```

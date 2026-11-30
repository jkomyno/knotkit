# `knotkit/scalar-sketch` 0.1.0 evaluation

Source revision `6ab76f17031f` (Git HEAD `6ab76f17031f2d0e52373b5c42588447963e639f`).

## Measured accuracy

Dataset `deterministic-mixed-v1`, sketch seed 7, case input size 256, timing batch size 32. All families use 32 disjoint windows per scalar case. The maximum and median span repetitions, overlaps where applicable, and the four scalar kinds (string, bytes, uint32, uint64). Sample size counts queries or estimates per scalar case. Bloom counts describe the worst repetition. Timing uses seven separate measured repetitions.

MinHash exact Jaccard ratios are 0.25, 0.5, 0.75 in every window. Repetition indices and input offsets start at zero.

- bun: Bun 1.4.4, JavaScriptCore, Darwin 23.4.0 arm64, Apple M1 Pro, 10 logical cores.
- webview: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko), Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko), Darwin 23.4.0 arm64, Apple M1 Pro, 10 logical cores.

Accuracy wall time sums case execution for Knotkit and the baseline, including setup and excluding bundling and timing samples.

- bun: 10615.838 ms.
- webview: 12781.000 ms.

| Family | Runtime | Metric | Target maximum | Maximum | Median | Worst repetition (kind, index, offset, overlap) | False positives / absent queries | Sample size per scalar case | Configuration | Target result |
| --- | --- | --- | ---: | ---: | ---: | --- | ---: | ---: | --- | --- |
| count-min-sketch | bun | normalized-overestimate | 0.02 | 0 | 0 | bytes, 0, 0, — | — | 1024 | `epsilon=0.01,confidence=0.99,width=512,depth=5` | Met |
| count-min-sketch | webview | normalized-overestimate | 0.02 | 0 | 0 | bytes, 0, 0, — | — | 1024 | `epsilon=0.01,confidence=0.99,width=512,depth=5` | Met |
| hyperloglog | bun | relative-error | 0.12 | 0.05208953993257215 | 0.012774933772351393 | uint64, 19, 4864, — | — | 32 | `precision=10,registerCount=1024` | Met |
| hyperloglog | webview | relative-error | 0.12 | 0.05208953993257215 | 0.012774933772351393 | uint64, 19, 4864, — | — | 32 | `precision=10,registerCount=1024` | Met |
| minhash | bun | absolute-error | 0.18 | 0.1484375 | 0.0234375 | bytes, 12, 3072, 0.5 | — | 96 | `signatureSize=128` | Met |
| minhash | webview | absolute-error | 0.18 | 0.1484375 | 0.0234375 | bytes, 12, 3072, 0.5 | — | 96 | `signatureSize=128` | Met |
| split-block-bloom-filter | bun | false-positive-rate | 0.03 | 0.002685546875 | 0.0009765625 | uint64, 21, 5376, — | 11 / 4096 | 131072 | `expectedEntries=256,targetFalsePositiveProbability=0.01` | Met |
| split-block-bloom-filter | webview | false-positive-rate | 0.03 | 0.002685546875 | 0.0009765625 | uint64, 21, 5376, — | 11 / 4096 | 131072 | `expectedEntries=256,targetFalsePositiveProbability=0.01` | Met |

### Baseline accuracy target misses

- **MISSED TARGET** `bloom-filters@3.0.4`, `hyperloglog/bytes/default-v1` on bun: measured relative-error 0.5716074577745316 against 0.12 with sample size 32. See `raw/bun.json#hyperloglog/bytes/default-v1|bloom-filters|query`.
- **MISSED TARGET** `bloom-filters@3.0.4`, `hyperloglog/bytes/default-v1` on webview: measured relative-error 0.5716074577745316 against 0.12 with sample size 32. See `raw/webview.json#hyperloglog/bytes/default-v1|bloom-filters|query`.
- **MISSED TARGET** `bloom-filters@3.0.4`, `hyperloglog/string/default-v1` on bun: measured relative-error 0.5889610641689242 against 0.12 with sample size 32. See `raw/bun.json#hyperloglog/string/default-v1|bloom-filters|query`.
- **MISSED TARGET** `bloom-filters@3.0.4`, `hyperloglog/string/default-v1` on webview: measured relative-error 0.5889610641689242 against 0.12 with sample size 32. See `raw/webview.json#hyperloglog/string/default-v1|bloom-filters|query`.
- **MISSED TARGET** `bloom-filters@3.0.4`, `hyperloglog/uint32/default-v1` on bun: measured relative-error 0.5716074577745316 against 0.12 with sample size 32. See `raw/bun.json#hyperloglog/uint32/default-v1|bloom-filters|query`.
- **MISSED TARGET** `bloom-filters@3.0.4`, `hyperloglog/uint32/default-v1` on webview: measured relative-error 0.5716074577745316 against 0.12 with sample size 32. See `raw/webview.json#hyperloglog/uint32/default-v1|bloom-filters|query`.
- **MISSED TARGET** `bloom-filters@3.0.4`, `hyperloglog/uint64/default-v1` on bun: measured relative-error 0.5802936718285628 against 0.12 with sample size 32. See `raw/bun.json#hyperloglog/uint64/default-v1|bloom-filters|query`.
- **MISSED TARGET** `bloom-filters@3.0.4`, `hyperloglog/uint64/default-v1` on webview: measured relative-error 0.5802936718285628 against 0.12 with sample size 32. See `raw/webview.json#hyperloglog/uint64/default-v1|bloom-filters|query`.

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
| count-min-sketch/bytes/default-v1 | bun | bloom-filters | construction | 11770.51 | 585.37 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/bytes/default-v1 | bun | knotkit | construction | 2887.04 | 48.67 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/bytes/default-v1 | bun | knotkit | merge | 4886.07 | 47.37 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/bytes/default-v1 | bun | bloom-filters | query | 1368.98 | 13.53 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/bytes/default-v1 | bun | knotkit | query | 1537.90 | 28.99 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/bytes/default-v1 | bun | knotkit | reduce | 4646.16 | 133.71 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/bytes/default-v1 | bun | knotkit | restore | 8155.44 | 391.03 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/bytes/default-v1 | bun | knotkit | serialize | 4850.26 | 87.64 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/bytes/default-v1 | bun | bloom-filters | update | 1321.61 | 24.62 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/bytes/default-v1 | bun | knotkit | update | 1961.45 | 26.90 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/bytes/default-v1 | webview | bloom-filters | construction | 13671.88 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/bytes/default-v1 | webview | knotkit | construction | 5859.38 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/bytes/default-v1 | webview | knotkit | merge | 3906.25 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/bytes/default-v1 | webview | bloom-filters | query | 1953.13 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/bytes/default-v1 | webview | knotkit | query | 1953.13 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/bytes/default-v1 | webview | knotkit | reduce | 3906.25 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/bytes/default-v1 | webview | knotkit | restore | 11718.75 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/bytes/default-v1 | webview | knotkit | serialize | 5859.38 | 1953.13 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/bytes/default-v1 | webview | bloom-filters | update | 1953.13 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/bytes/default-v1 | webview | knotkit | update | 1953.13 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/string/default-v1 | bun | bloom-filters | construction | 10989.42 | 550.37 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/string/default-v1 | bun | knotkit | construction | 3207.28 | 285.56 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/string/default-v1 | bun | knotkit | merge | 4845.95 | 70.07 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/string/default-v1 | bun | bloom-filters | query | 1821.02 | 55.87 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/string/default-v1 | bun | knotkit | query | 12628.44 | 184.96 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/string/default-v1 | bun | knotkit | reduce | 4651.94 | 46.79 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/string/default-v1 | bun | knotkit | restore | 8072.02 | 667.48 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/string/default-v1 | bun | knotkit | serialize | 4895.02 | 208.98 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/string/default-v1 | bun | bloom-filters | update | 1790.81 | 38.13 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/string/default-v1 | bun | knotkit | update | 12396.16 | 125.18 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/string/default-v1 | webview | bloom-filters | construction | 13671.87 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/string/default-v1 | webview | knotkit | construction | 5859.38 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/string/default-v1 | webview | knotkit | merge | 5859.38 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/string/default-v1 | webview | bloom-filters | query | 2929.69 | 488.28 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/string/default-v1 | webview | knotkit | query | 12695.31 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/string/default-v1 | webview | knotkit | reduce | 3906.25 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/string/default-v1 | webview | knotkit | restore | 11718.75 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/string/default-v1 | webview | knotkit | serialize | 5859.38 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/string/default-v1 | webview | bloom-filters | update | 2929.69 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/string/default-v1 | webview | knotkit | update | 14160.16 | 488.28 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint32/default-v1 | bun | bloom-filters | construction | 11425.21 | 438.88 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint32/default-v1 | bun | knotkit | construction | 3129.39 | 155.52 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint32/default-v1 | bun | knotkit | merge | 4720.87 | 10.01 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint32/default-v1 | bun | bloom-filters | query | 1300.60 | 11.88 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint32/default-v1 | bun | knotkit | query | 1696.72 | 36.01 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint32/default-v1 | bun | knotkit | reduce | 4480.79 | 143.55 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint32/default-v1 | bun | knotkit | restore | 7811.12 | 393.96 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint32/default-v1 | bun | knotkit | serialize | 4856.20 | 137.70 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint32/default-v1 | bun | bloom-filters | update | 1293.54 | 23.25 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint32/default-v1 | bun | knotkit | update | 1682.72 | 13.59 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint32/default-v1 | webview | bloom-filters | construction | 13671.88 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint32/default-v1 | webview | knotkit | construction | 5859.38 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint32/default-v1 | webview | knotkit | merge | 5859.38 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint32/default-v1 | webview | bloom-filters | query | 1953.13 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint32/default-v1 | webview | knotkit | query | 1953.13 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint32/default-v1 | webview | knotkit | reduce | 3906.25 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint32/default-v1 | webview | knotkit | restore | 11718.75 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint32/default-v1 | webview | knotkit | serialize | 5859.38 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint32/default-v1 | webview | bloom-filters | update | 1953.13 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint32/default-v1 | webview | knotkit | update | 1953.13 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint64/default-v1 | bun | bloom-filters | construction | 11521.89 | 103.27 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint64/default-v1 | bun | knotkit | construction | 2904.79 | 71.94 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint64/default-v1 | bun | knotkit | merge | 4773.93 | 33.77 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint64/default-v1 | bun | bloom-filters | query | 1394.47 | 67.85 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint64/default-v1 | bun | knotkit | query | 2931.09 | 49.89 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint64/default-v1 | bun | knotkit | reduce | 4644.69 | 111.41 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint64/default-v1 | bun | knotkit | restore | 8010.82 | 503.99 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint64/default-v1 | bun | knotkit | serialize | 4957.36 | 151.29 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint64/default-v1 | bun | bloom-filters | update | 1433.00 | 66.26 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint64/default-v1 | bun | knotkit | update | 2941.57 | 52.84 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint64/default-v1 | webview | bloom-filters | construction | 13671.87 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint64/default-v1 | webview | knotkit | construction | 5859.38 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint64/default-v1 | webview | knotkit | merge | 5859.38 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint64/default-v1 | webview | bloom-filters | query | 1953.13 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint64/default-v1 | webview | knotkit | query | 4394.53 | 488.28 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint64/default-v1 | webview | knotkit | reduce | 5859.37 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint64/default-v1 | webview | knotkit | restore | 11718.75 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint64/default-v1 | webview | knotkit | serialize | 5859.38 | 0.00 | 0 | 10240 | 10320 | 178485 |
| count-min-sketch/uint64/default-v1 | webview | bloom-filters | update | 1953.13 | 0.00 | 0 | 20480 | 5217 | 147296 |
| count-min-sketch/uint64/default-v1 | webview | knotkit | update | 4394.53 | 488.28 | 0 | 10240 | 10320 | 178485 |
| hyperloglog/bytes/default-v1 | bun | knotkit | construction | 498.21 | 7.32 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/bytes/default-v1 | bun | knotkit | merge | 786.21 | 7.08 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/bytes/default-v1 | bun | knotkit | query | 10.34 | 0.02 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/bytes/default-v1 | bun | knotkit | reduce | 886.39 | 15.71 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/bytes/default-v1 | bun | knotkit | restore | 2417.07 | 33.29 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/bytes/default-v1 | bun | knotkit | serialize | 734.05 | 36.62 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/bytes/default-v1 | bun | knotkit | update | 316.16 | 25.25 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/bytes/default-v1 | webview | knotkit | construction | 0.00 | 0.00 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/bytes/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/bytes/default-v1 | webview | knotkit | query | 0.00 | 0.00 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/bytes/default-v1 | webview | knotkit | reduce | 1953.13 | 0.00 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/bytes/default-v1 | webview | knotkit | restore | 3906.25 | 1953.12 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/bytes/default-v1 | webview | knotkit | serialize | 0.00 | 0.00 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/bytes/default-v1 | webview | knotkit | update | 488.28 | 0.00 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/string/default-v1 | bun | knotkit | construction | 563.64 | 12.37 | 0.04690165081337527 | 1024 | 1096 | 178485 |
| hyperloglog/string/default-v1 | bun | knotkit | merge | 798.01 | 22.54 | 0.04690165081337527 | 1024 | 1096 | 178485 |
| hyperloglog/string/default-v1 | bun | knotkit | query | 16.07 | 0.14 | 0.04690165081337527 | 1024 | 1096 | 178485 |
| hyperloglog/string/default-v1 | bun | knotkit | reduce | 953.53 | 36.62 | 0.04690165081337527 | 1024 | 1096 | 178485 |
| hyperloglog/string/default-v1 | bun | knotkit | restore | 2498.37 | 57.54 | 0.04690165081337527 | 1024 | 1096 | 178485 |
| hyperloglog/string/default-v1 | bun | knotkit | serialize | 783.86 | 60.30 | 0.04690165081337527 | 1024 | 1096 | 178485 |
| hyperloglog/string/default-v1 | bun | knotkit | update | 2231.14 | 33.92 | 0.04690165081337527 | 1024 | 1096 | 178485 |
| hyperloglog/string/default-v1 | webview | knotkit | construction | 1953.12 | 0.00 | 0.04690165081337527 | 1024 | 1096 | 178485 |
| hyperloglog/string/default-v1 | webview | knotkit | merge | 1953.12 | 0.00 | 0.04690165081337527 | 1024 | 1096 | 178485 |
| hyperloglog/string/default-v1 | webview | knotkit | query | 0.00 | 0.00 | 0.04690165081337527 | 1024 | 1096 | 178485 |
| hyperloglog/string/default-v1 | webview | knotkit | reduce | 1953.12 | 0.00 | 0.04690165081337527 | 1024 | 1096 | 178485 |
| hyperloglog/string/default-v1 | webview | knotkit | restore | 3906.25 | 0.00 | 0.04690165081337527 | 1024 | 1096 | 178485 |
| hyperloglog/string/default-v1 | webview | knotkit | serialize | 1953.12 | 0.00 | 0.04690165081337527 | 1024 | 1096 | 178485 |
| hyperloglog/string/default-v1 | webview | knotkit | update | 2441.41 | 0.00 | 0.04690165081337527 | 1024 | 1096 | 178485 |
| hyperloglog/uint32/default-v1 | bun | knotkit | construction | 502.85 | 33.77 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/uint32/default-v1 | bun | knotkit | merge | 769.53 | 6.59 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/uint32/default-v1 | bun | knotkit | query | 8.10 | 0.08 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/uint32/default-v1 | bun | knotkit | reduce | 886.07 | 3.58 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/uint32/default-v1 | bun | knotkit | restore | 2698.49 | 218.10 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/uint32/default-v1 | bun | knotkit | serialize | 785.73 | 28.89 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/uint32/default-v1 | bun | knotkit | update | 323.79 | 5.35 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/uint32/default-v1 | webview | knotkit | construction | 1953.13 | 0.00 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/uint32/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/uint32/default-v1 | webview | knotkit | query | 0.00 | 0.00 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/uint32/default-v1 | webview | knotkit | reduce | 1953.13 | 0.00 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/uint32/default-v1 | webview | knotkit | restore | 3906.25 | 0.00 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/uint32/default-v1 | webview | knotkit | serialize | 0.00 | 0.00 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/uint32/default-v1 | webview | knotkit | update | 488.28 | 0.00 | 0.02778058296714392 | 1024 | 1096 | 178485 |
| hyperloglog/uint64/default-v1 | bun | knotkit | construction | 550.46 | 46.79 | 0.05208953993257215 | 1024 | 1096 | 178485 |
| hyperloglog/uint64/default-v1 | bun | knotkit | merge | 779.22 | 24.33 | 0.05208953993257215 | 1024 | 1096 | 178485 |
| hyperloglog/uint64/default-v1 | bun | knotkit | query | 7.53 | 0.00 | 0.05208953993257215 | 1024 | 1096 | 178485 |
| hyperloglog/uint64/default-v1 | bun | knotkit | reduce | 858.56 | 4.72 | 0.05208953993257215 | 1024 | 1096 | 178485 |
| hyperloglog/uint64/default-v1 | bun | knotkit | restore | 2531.41 | 59.73 | 0.05208953993257215 | 1024 | 1096 | 178485 |
| hyperloglog/uint64/default-v1 | bun | knotkit | serialize | 818.85 | 23.19 | 0.05208953993257215 | 1024 | 1096 | 178485 |
| hyperloglog/uint64/default-v1 | bun | knotkit | update | 606.87 | 21.12 | 0.05208953993257215 | 1024 | 1096 | 178485 |
| hyperloglog/uint64/default-v1 | webview | knotkit | construction | 1953.13 | 0.00 | 0.05208953993257215 | 1024 | 1096 | 178485 |
| hyperloglog/uint64/default-v1 | webview | knotkit | merge | 1953.12 | 0.00 | 0.05208953993257215 | 1024 | 1096 | 178485 |
| hyperloglog/uint64/default-v1 | webview | knotkit | query | 0.00 | 0.00 | 0.05208953993257215 | 1024 | 1096 | 178485 |
| hyperloglog/uint64/default-v1 | webview | knotkit | reduce | 1953.13 | 0.00 | 0.05208953993257215 | 1024 | 1096 | 178485 |
| hyperloglog/uint64/default-v1 | webview | knotkit | restore | 3906.25 | 0.00 | 0.05208953993257215 | 1024 | 1096 | 178485 |
| hyperloglog/uint64/default-v1 | webview | knotkit | serialize | 1953.12 | 1953.12 | 0.05208953993257215 | 1024 | 1096 | 178485 |
| hyperloglog/uint64/default-v1 | webview | knotkit | update | 976.56 | 0.00 | 0.05208953993257215 | 1024 | 1096 | 178485 |
| minhash/bytes/default-v1 | bun | knotkit | construction | 43708.31 | 648.44 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/bytes/default-v1 | bun | knotkit | merge | 303.14 | 0.81 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/bytes/default-v1 | bun | knotkit | query | 279.89 | 8.77 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/bytes/default-v1 | bun | knotkit | reduce | 235.11 | 3.58 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/bytes/default-v1 | bun | knotkit | restore | 45183.43 | 636.80 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/bytes/default-v1 | bun | knotkit | serialize | 1098.06 | 19.94 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/bytes/default-v1 | bun | knotkit | update | 43753.54 | 260.01 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/bytes/default-v1 | webview | knotkit | construction | 125000.00 | 0.00 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/bytes/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/bytes/default-v1 | webview | knotkit | query | 488.28 | 0.00 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/bytes/default-v1 | webview | knotkit | reduce | 0.00 | 0.00 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/bytes/default-v1 | webview | knotkit | restore | 93750.00 | 0.00 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/bytes/default-v1 | webview | knotkit | serialize | 1953.13 | 0.00 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/bytes/default-v1 | webview | knotkit | update | 45410.16 | 488.28 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/string/default-v1 | bun | knotkit | construction | 40635.44 | 1153.69 | 0.109375 | 1024 | 1096 | 178485 |
| minhash/string/default-v1 | bun | knotkit | merge | 307.45 | 1.14 | 0.109375 | 1024 | 1096 | 178485 |
| minhash/string/default-v1 | bun | knotkit | query | 289.14 | 1.51 | 0.109375 | 1024 | 1096 | 178485 |
| minhash/string/default-v1 | bun | knotkit | reduce | 269.61 | 8.38 | 0.109375 | 1024 | 1096 | 178485 |
| minhash/string/default-v1 | bun | knotkit | restore | 53196.70 | 3786.46 | 0.109375 | 1024 | 1096 | 178485 |
| minhash/string/default-v1 | bun | knotkit | serialize | 1117.68 | 79.18 | 0.109375 | 1024 | 1096 | 178485 |
| minhash/string/default-v1 | bun | knotkit | update | 300840.50 | 1912.29 | 0.109375 | 1024 | 1096 | 178485 |
| minhash/string/default-v1 | webview | knotkit | construction | 62500.00 | 0.00 | 0.109375 | 1024 | 1096 | 178485 |
| minhash/string/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.109375 | 1024 | 1096 | 178485 |
| minhash/string/default-v1 | webview | knotkit | query | 488.28 | 0.00 | 0.109375 | 1024 | 1096 | 178485 |
| minhash/string/default-v1 | webview | knotkit | reduce | 0.00 | 0.00 | 0.109375 | 1024 | 1096 | 178485 |
| minhash/string/default-v1 | webview | knotkit | restore | 101562.50 | 1953.13 | 0.109375 | 1024 | 1096 | 178485 |
| minhash/string/default-v1 | webview | knotkit | serialize | 1953.13 | 0.00 | 0.109375 | 1024 | 1096 | 178485 |
| minhash/string/default-v1 | webview | knotkit | update | 339355.47 | 5371.09 | 0.109375 | 1024 | 1096 | 178485 |
| minhash/uint32/default-v1 | bun | knotkit | construction | 39325.56 | 2414.12 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint32/default-v1 | bun | knotkit | merge | 306.72 | 2.20 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint32/default-v1 | bun | knotkit | query | 283.85 | 3.03 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint32/default-v1 | bun | knotkit | reduce | 244.06 | 6.43 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint32/default-v1 | bun | knotkit | restore | 47441.73 | 193.12 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint32/default-v1 | bun | knotkit | serialize | 1139.24 | 30.60 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint32/default-v1 | bun | knotkit | update | 51191.26 | 375.22 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint32/default-v1 | webview | knotkit | construction | 62500.00 | 0.00 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint32/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint32/default-v1 | webview | knotkit | query | 488.28 | 0.00 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint32/default-v1 | webview | knotkit | reduce | 0.00 | 0.00 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint32/default-v1 | webview | knotkit | restore | 93750.00 | 1953.12 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint32/default-v1 | webview | knotkit | serialize | 1953.13 | 0.00 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint32/default-v1 | webview | knotkit | update | 49316.41 | 488.28 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint64/default-v1 | bun | knotkit | construction | 42664.06 | 1510.38 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint64/default-v1 | bun | knotkit | merge | 305.34 | 1.06 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint64/default-v1 | bun | knotkit | query | 301.09 | 15.85 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint64/default-v1 | bun | knotkit | reduce | 242.11 | 1.46 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint64/default-v1 | bun | knotkit | restore | 51607.26 | 1391.60 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint64/default-v1 | bun | knotkit | serialize | 1164.06 | 35.40 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint64/default-v1 | bun | knotkit | update | 90907.08 | 2567.73 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint64/default-v1 | webview | knotkit | construction | 62500.00 | 0.00 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint64/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint64/default-v1 | webview | knotkit | query | 488.28 | 0.00 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint64/default-v1 | webview | knotkit | reduce | 0.00 | 0.00 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint64/default-v1 | webview | knotkit | restore | 91796.88 | 1953.13 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint64/default-v1 | webview | knotkit | serialize | 1953.12 | 0.00 | 0.1484375 | 1024 | 1096 | 178485 |
| minhash/uint64/default-v1 | webview | knotkit | update | 104003.91 | 1464.84 | 0.1484375 | 1024 | 1096 | 178485 |
| split-block-bloom-filter/bytes/default-v1 | bun | bloom-filters | construction | 7522.22 | 219.24 | 0.013671875 | 307 | 508 | 147296 |
| split-block-bloom-filter/bytes/default-v1 | bun | knotkit | construction | 1088.87 | 2.28 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/bytes/default-v1 | bun | knotkit | merge | 145.10 | 1.06 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/bytes/default-v1 | bun | bloom-filters | query | 1443.16 | 35.79 | 0.013671875 | 307 | 508 | 147296 |
| split-block-bloom-filter/bytes/default-v1 | bun | knotkit | query | 312.15 | 3.13 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/bytes/default-v1 | bun | knotkit | reduce | 305.18 | 2.28 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/bytes/default-v1 | bun | knotkit | restore | 2095.95 | 18.23 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/bytes/default-v1 | bun | knotkit | serialize | 868.65 | 91.80 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/bytes/default-v1 | bun | bloom-filters | update | 1424.38 | 42.91 | 0.013671875 | 307 | 508 | 147296 |
| split-block-bloom-filter/bytes/default-v1 | bun | knotkit | update | 292.60 | 1.20 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/bytes/default-v1 | webview | bloom-filters | construction | 7812.50 | 1953.13 | 0.013671875 | 307 | 508 | 147296 |
| split-block-bloom-filter/bytes/default-v1 | webview | knotkit | construction | 1953.13 | 0.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/bytes/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/bytes/default-v1 | webview | bloom-filters | query | 1953.13 | 0.00 | 0.013671875 | 307 | 508 | 147296 |
| split-block-bloom-filter/bytes/default-v1 | webview | knotkit | query | 488.28 | 0.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/bytes/default-v1 | webview | knotkit | reduce | 0.00 | 0.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/bytes/default-v1 | webview | knotkit | restore | 3906.25 | 0.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/bytes/default-v1 | webview | knotkit | serialize | 1953.13 | 0.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/bytes/default-v1 | webview | bloom-filters | update | 1953.13 | 0.00 | 0.013671875 | 307 | 508 | 147296 |
| split-block-bloom-filter/bytes/default-v1 | webview | knotkit | update | 488.28 | 0.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/string/default-v1 | bun | bloom-filters | construction | 8444.58 | 612.47 | 0.013427734375 | 307 | 508 | 147296 |
| split-block-bloom-filter/string/default-v1 | bun | knotkit | construction | 1315.67 | 15.63 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/string/default-v1 | bun | knotkit | merge | 163.98 | 5.94 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/string/default-v1 | bun | bloom-filters | query | 1873.03 | 16.80 | 0.013427734375 | 307 | 508 | 147296 |
| split-block-bloom-filter/string/default-v1 | bun | knotkit | query | 2198.28 | 18.70 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/string/default-v1 | bun | knotkit | reduce | 311.36 | 4.56 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/string/default-v1 | bun | knotkit | restore | 2484.13 | 97.33 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/string/default-v1 | bun | knotkit | serialize | 1163.74 | 54.93 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/string/default-v1 | bun | bloom-filters | update | 1937.34 | 74.48 | 0.013427734375 | 307 | 508 | 147296 |
| split-block-bloom-filter/string/default-v1 | bun | knotkit | update | 2263.45 | 22.30 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/string/default-v1 | webview | bloom-filters | construction | 7812.50 | 0.00 | 0.013427734375 | 307 | 508 | 147296 |
| split-block-bloom-filter/string/default-v1 | webview | knotkit | construction | 1953.13 | 0.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/string/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/string/default-v1 | webview | bloom-filters | query | 2929.69 | 0.00 | 0.013427734375 | 307 | 508 | 147296 |
| split-block-bloom-filter/string/default-v1 | webview | knotkit | query | 2441.41 | 0.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/string/default-v1 | webview | knotkit | reduce | 0.00 | 0.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/string/default-v1 | webview | knotkit | restore | 3906.25 | 0.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/string/default-v1 | webview | knotkit | serialize | 1953.13 | 0.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/string/default-v1 | webview | bloom-filters | update | 2929.69 | 0.00 | 0.013427734375 | 307 | 508 | 147296 |
| split-block-bloom-filter/string/default-v1 | webview | knotkit | update | 2441.41 | 0.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint32/default-v1 | bun | bloom-filters | construction | 7542.07 | 122.39 | 0.013671875 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint32/default-v1 | bun | knotkit | construction | 1106.93 | 5.53 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint32/default-v1 | bun | knotkit | merge | 142.42 | 0.24 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint32/default-v1 | bun | bloom-filters | query | 1404.22 | 19.33 | 0.013671875 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint32/default-v1 | bun | knotkit | query | 325.72 | 4.15 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint32/default-v1 | bun | knotkit | reduce | 314.86 | 2.12 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint32/default-v1 | bun | knotkit | restore | 1988.85 | 73.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint32/default-v1 | bun | knotkit | serialize | 882.97 | 27.18 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint32/default-v1 | bun | bloom-filters | update | 1383.34 | 12.08 | 0.013671875 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint32/default-v1 | bun | knotkit | update | 330.24 | 1.28 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint32/default-v1 | webview | bloom-filters | construction | 7812.50 | 0.00 | 0.013671875 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint32/default-v1 | webview | knotkit | construction | 1953.13 | 0.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint32/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint32/default-v1 | webview | bloom-filters | query | 1953.13 | 0.00 | 0.013671875 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint32/default-v1 | webview | knotkit | query | 488.28 | 0.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint32/default-v1 | webview | knotkit | reduce | 0.00 | 0.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint32/default-v1 | webview | knotkit | restore | 3906.25 | 1953.12 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint32/default-v1 | webview | knotkit | serialize | 1953.13 | 1953.13 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint32/default-v1 | webview | bloom-filters | update | 1953.13 | 0.00 | 0.013671875 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint32/default-v1 | webview | knotkit | update | 488.28 | 0.00 | 0.00244140625 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint64/default-v1 | bun | bloom-filters | construction | 7467.94 | 98.30 | 0.01318359375 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint64/default-v1 | bun | knotkit | construction | 1122.31 | 9.12 | 0.002685546875 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint64/default-v1 | bun | knotkit | merge | 147.22 | 0.81 | 0.002685546875 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint64/default-v1 | bun | bloom-filters | query | 1536.54 | 35.20 | 0.01318359375 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint64/default-v1 | bun | knotkit | query | 681.86 | 16.07 | 0.002685546875 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint64/default-v1 | bun | knotkit | reduce | 316.73 | 5.21 | 0.002685546875 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint64/default-v1 | bun | knotkit | restore | 2218.59 | 56.48 | 0.002685546875 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint64/default-v1 | bun | knotkit | serialize | 864.58 | 43.21 | 0.002685546875 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint64/default-v1 | bun | bloom-filters | update | 1619.81 | 60.85 | 0.01318359375 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint64/default-v1 | bun | knotkit | update | 678.36 | 27.59 | 0.002685546875 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint64/default-v1 | webview | bloom-filters | construction | 7812.50 | 0.00 | 0.01318359375 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint64/default-v1 | webview | knotkit | construction | 1953.13 | 0.00 | 0.002685546875 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint64/default-v1 | webview | knotkit | merge | 0.00 | 0.00 | 0.002685546875 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint64/default-v1 | webview | bloom-filters | query | 1953.13 | 0.00 | 0.01318359375 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint64/default-v1 | webview | knotkit | query | 976.56 | 0.00 | 0.002685546875 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint64/default-v1 | webview | knotkit | reduce | 0.00 | 0.00 | 0.002685546875 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint64/default-v1 | webview | knotkit | restore | 3906.25 | 0.00 | 0.002685546875 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint64/default-v1 | webview | knotkit | serialize | 1953.13 | 0.00 | 0.002685546875 | 512 | 592 | 178485 |
| split-block-bloom-filter/uint64/default-v1 | webview | bloom-filters | update | 2441.41 | 0.00 | 0.01318359375 | 307 | 508 | 147296 |
| split-block-bloom-filter/uint64/default-v1 | webview | knotkit | update | 976.56 | 0.00 | 0.002685546875 | 512 | 592 | 178485 |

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

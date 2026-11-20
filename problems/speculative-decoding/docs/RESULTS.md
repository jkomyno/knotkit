# Speculative decoding study results

## TinyStories CUDA holdout

A trained n-gram draft reduced paired latency by **39.1%** on one NVIDIA A10, equivalent to **1.64×** the target-only
decoding rate. The 95% interval for the latency reduction was **36.1% to 42.0%**. The runner checked that all 50
held-out continuations matched the target-only output token for token.

| Method                        | Median latency | Target decode calls |
| ----------------------------- | -------------: | ------------------: |
| Target only                   |       229.8 ms |               3,200 |
| TinyStories with n-gram draft |       141.3 ms |               1,761 |

Development selected up to eight proposals with a confidence cutoff of 0.20 from six candidates on ten prompts. That
configuration had 39.9% lower development latency. The holdout used 25 new story prompts with two seeds per prompt and
64 generated tokens. The estimate is one minus the geometric mean of the paired latency ratios, with a 5,000-replicate
prompt bootstrap for the interval. Samples for both seeds travel with the prompt. The prespecified threshold was a 5%
reduction at the interval's lower bound. Wall time includes both prompt prefill and generation. The forward counts in
the table cover generation. [Study configuration](../configs/tiny-stories.json) · [CUDA runner](../python/tiny_study.py)

The draft committed 1,439 proposals across 3,200 output tokens, saving 45.0% of target decode calls. Training on Modal
scored 37,574 positions from 100 TinyStories training documents to produce 14,829 suffix entries. The checkpoint,
tokenizer and draft table total 1,465,416 bytes (1.40 MiB). The CUDA timing used eager PyTorch 2.8.0 with CUDA 12.8,
Transformers 4.57.1, float32 SDPA and NVIDIA driver 610.57.04. The preflight maximum difference between block and
sequential probabilities was 1.16e-6. The numbers apply to story continuations on this CUDA runtime. Browser latency
remains unmeasured.
[Pinned checkpoint](https://huggingface.co/karpathy/tinyllamas/tree/0bd21da7698eaf29a0d7de3992de8a46ef624add/stories260K)
· [Training corpus](https://huggingface.co/datasets/roneneldan/TinyStories)

A second Modal run on a different A10 repeated the same workload. It selected the same draft configuration,
independently produced the same draft table bytes, and measured a 39.3% reduction with a 95% interval of 36.4% to 42.1%.
All 50 continuations again matched token for token.

### TinyStories replay

The archive contains the trained table, both runs' raw pairs and reports, and the exact runner and configuration used
for scoring. The runner snapshots differ only in import order and how the tokenizer iterates adjacent pairs. The
checked-in configuration formats the same JSON values. The archive SHA-256 is
`2c5bb56e5222a5199b7194b7bdd0ae6a27e43e2c9c0ea52dd4e7571181513bd1`.
[Raw evidence and source snapshots](../holdout/modal-a10-tiny-stories-2026-11-19.tar.gz)

From the problem directory, regenerate both holdout reports from their recorded pairs. This uses the locked Python
environment and runs on CPU. The comparison allows for last-bit differences between platform math libraries.

```sh
mkdir -p build/tiny-replay
tar -xzf holdout/modal-a10-tiny-stories-2026-11-19.tar.gz -C build/tiny-replay
PYTHONPATH=python uv run --project python --locked python -B - <<'PY'
import json
import math
from pathlib import Path

from tiny_study import summarize

root = Path("build/tiny-replay")
config = json.loads((root / "source/config.json").read_bytes())
for run in ("primary", "replication"):
    pairs = json.loads((root / run / "holdout.json").read_bytes())
    report = summarize(pairs, config["bootstrap_seed"])
    report["passed"] = report["latency_reduction_ci95"][0] >= config["minimum_latency_reduction"]
    expected = json.loads((root / run / "report.json").read_bytes())
    for key in ("latency_reduction", "latency_reduction_ci95"):
        actual_values = report.pop(key)
        expected_values = expected.pop(key)
        if isinstance(actual_values, float):
            actual_values, expected_values = [actual_values], [expected_values]
        for actual, recorded in zip(actual_values, expected_values, strict=True):
            assert math.isclose(actual, recorded, rel_tol=0, abs_tol=1e-12)
    assert report == expected
    print(f"{run}: report verified")
PY
```

## CPU correctness

The exact bigint oracle matched all 27 target sequence masses at each draft length from 1 through 3. The full-target
correction control differed, and replacing the production residual with the full target row makes the scripted rejection
test fail.

The seeded diagnostic used 6,000 samples per method with draft length 2. The smallest expected count was 23.4375 against
a floor of 20. The control's independently enumerated Pearson divergence was 0.319824, giving a design noncentrality of
approximately 1,919 at this sample count.

| Method                         |       Seed | χ², 26 degrees of freedom |              p-value | RNG draws |
| ------------------------------ | ---------: | ------------------------: | -------------------: | --------: |
| TypeScript sampler             | 1511464457 |                 25.359052 |             0.498731 |    85,265 |
| Full-target correction control | 2977255474 |               2102.421333 | Below binary64 range |    44,554 |

The biased control rejected at α = 0.01 and the production sampler did not. The script fails if either outcome flips.
Total source draws were 129,819. [Reproduction command](../README.md#usage) ·
[Diagnostic source](../__tests__/bench/sampler-quality.ts)

## Qwen CUDA control

Draft length 2 was selected on development. On the held-out prompts it had 37.4% higher median paired latency relative
to target-only decoding. The 95% interval for the paired improvement was -40.5% to -33.2%. Under the prespecified 5%
threshold, the result was a practical shortfall.

The scored run used one NVIDIA A10G on Modal with driver 620.70.06, CUDA 12.8, Python 3.12.13, PyTorch 2.8.0 and
Transformers 4.57.1. It used float32 SDPA with TF32 disabled. The device reported a 300 W power limit and maximum
graphics and memory clocks of 1710 and 6251 MHz. Both splits recorded 96 complete prompt-and-seed blocks with four
methods per block. [Frozen inputs](../configs/frozen.json) ·
[Raw evidence and replayed report](../holdout/modal-a10-2026-11-19.tar.gz)

### Preflight

The preliminary bfloat16 preflight exceeded the frozen probability limits. Its largest absolute delta was 0.03062 and
its largest total variation was 0.04207. The scored configuration switched to float32 before development and used the
same limits of 0.02 and 0.03. Across 56 float32 rows, the maxima were 3.9e-06 and 5.14e-06. The standalone draft ran at
40.53 tokens/s versus 34.64 for the target on the preflight prompt, a 1.170× ratio.

### Development selection

| Method      | Median paired latency ratio |  p50 ms | Pooled p95 ms | Tokens/s |
| ----------- | --------------------------: | ------: | ------------: | -------: |
| Target only |                      1.0000 | 1,804.1 |       1,849.9 |     35.3 |
| Draft 2     |                      1.3638 | 2,457.5 |       3,064.9 |     25.6 |
| Draft 4     |                      1.6451 | 2,962.4 |       4,074.9 |     21.6 |
| Draft 6     |                      1.6950 | 3,024.5 |       5,217.3 |     19.4 |

### Holdout sweep

The full sweep is descriptive. Draft length 2 is the frozen primary comparison. Calls and token counts sum across the 96
diagnostic trials for each method. Peak allocator memory includes both resident models.

| Method      |  p50 ms | Pooled p95 ms | Tokens/s | Peak GiB | Target calls | Draft calls |   Accepted / proposed |
| ----------- | ------: | ------------: | -------: | -------: | -----------: | ----------: | --------------------: |
| Target only | 1,789.5 |       1,850.7 |     35.6 |     7.62 |        6,144 |           0 |                     — |
| Draft 2     | 2,466.4 |       2,992.4 |     26.0 |     7.63 |        2,645 |       5,184 | 3,499 / 5,184 (67.5%) |
| Draft 4     | 2,905.2 |       4,148.5 |     21.9 |     7.63 |        2,045 |       7,909 | 4,099 / 7,909 (51.8%) |
| Draft 6     | 3,166.9 |       5,555.4 |     19.2 |     7.64 |        1,750 |       9,985 | 4,394 / 9,985 (44.0%) |

Diagnostics used CUDA events around the forward calls. Prefill is each model's first forward. The assisted target
prefill includes its first verification block. Overhead is the median paired change from enabling diagnostics.

| Method      | Target prefill ms | Target decode ms | Draft prefill ms | Draft decode ms | Diagnostic overhead ms |
| ----------- | ----------------: | ---------------: | ---------------: | --------------: | ---------------------: |
| Target only |              31.1 |          1,685.3 |              0.0 |             0.0 |                    3.4 |
| Draft 2     |              30.9 |            903.4 |             26.0 |         1,349.3 |                   40.7 |
| Draft 4     |              31.1 |            685.6 |             26.0 |         1,948.3 |                   38.3 |
| Draft 6     |              31.3 |            576.2 |             26.1 |         2,338.4 |                   32.0 |

For draft length 2, median draft decode took 1.35 seconds. This exceeded the 0.78-second difference between the
target-only and assisted median target decode times.

### Replay

The archive SHA-256 is `59c5730b974032a2c8e701da2b613107c58e092ccff3dc59a831db59819194c4`. It contains the byte-exact
preflight, development, frozen selection, holdout and aggregate report JSON. From this problem directory, extract it
into a fresh directory and replay the report.

```sh
mkdir -p build/replay
tar -xzf holdout/modal-a10-2026-11-19.tar.gz -C build/replay
bun --conditions=@knotkit/source analysis/report.ts replay \
  build/replay/preflight.json build/replay/development.json build/replay/selection.json build/replay/holdout.json \
  > build/replay/recomputed.json
cmp build/replay/report.json build/replay/recomputed.json
```

The tested result applies to this pair, accelerator, float32 configuration, prompt corpus and 64-token budget.

# Speculative decoding

A draft model predicts several next tokens so a target language model can check them in one pass. When the guesses are
good, the target can commit multiple tokens per pass.

The TypeScript sampler takes caller-supplied token probabilities and an injected random source. It can be bundled for
the browser. Separate CUDA studies time single-sequence generation in the locked Python environment.
[Study results](./docs/RESULTS.md)

## Origin

Leviathan, Kalman and Matias describe speculative decoding that accepts a draft token with probability
`min(1, p(x)/q(x))` and samples a correction from the positive part of `p - q` after the first rejection. With exact
arithmetic, that step assigns each token an accepted mass of `min(p, q)` plus a correction mass of `max(p - q, 0)`. The
result is the target conditional law at each prefix. After full acceptance, a bonus token comes from the target row for
the new prefix.
[Fast Inference from Transformers via Speculative Decoding](https://proceedings.mlr.press/v202/leviathan23a.html)

The same paper predicts the speedup. If each proposal is accepted with rate α, draft length γ commits (1 − α^(γ+1)) / (1
− α) tokens per target call. With the draft's cost per call included, that model ranks the Qwen draft lengths correctly.
In both studies it predicts lower latency than was measured, because it leaves out per-round overhead.
[Decode arithmetic](./docs/RESULTS.md#decode-arithmetic)

The study builds on Knotkit revision `3808d9de815f709262cc6766b8b0724f2f83c855`.
[Statistics workspace merge](https://github.com/jkomyno/knotkit/pull/49)

## Usage

From this directory, import the reference sampler through its source entry point. Supply target and draft rows in
vocabulary order. A row provider receives a copy of the current prefix, including any prompt tokens supplied by the
caller. The return value includes continuation tokens and the proposals, acceptance count and optional target token for
each round.

```ts
import { splitmix32 } from 'knotkit/prng'
import { sampleSpeculative } from './src/index'

const sample = sampleSpeculative({
  vocabulary: [10, 20, 30],
  continuationLimit: 64,
  draftLength: 4,
  target: () => [0.5, 0.25, 0.25],
  draft: () => [0.625, 0.25, 0.125],
  random: splitmix32(1729),
})
```

Run the CPU checks and seeded diagnostic from the repository root.

```sh
bun --bun run --filter @knotkit/problem-speculative-decoding test
bun --bun run --filter @knotkit/problem-speculative-decoding quality
```

### Terminal demo

Vary the number of guesses per batch to see how draft quality changes the number of batches the target checks.

```sh
bun run demo:problem:speculative-decoding
```

![At 16 guesses per round, a matching draft yields 16.9 output tokens per target check, on the ideal k + 1 curve. A biased draft with acceptance 0.75 stalls at 3.8, on the expected curve below its ceiling of 4.](./figures/draft-acceptance.png)

A draft guesses the next few tokens so the target can check them in a batch. The first rejection stops the check and
discards the remaining guesses. The y-axis counts output tokens per verification batch: 2,048 divided by the simulated
rounds. A guess survives with probability α = Σ min(p, q), the overlap of the draft and target distributions: 1 for the
matching draft and 0.75 for the biased one. The grey curves are the expected tokens per round with k guesses, (1 −
α^(k+1)) / (1 − α). That is k + 1 when α = 1, and it never exceeds 1 / (1 − α) = 4 for the biased draft. At 16 guesses
per round the matching draft keeps every guess, while the biased draft keeps 17.8%. Every CPU run generates 2,048 output
tokens from a three-token vocabulary at seed 1729. [Separate GPU latency measurements](#tinystories-cuda-measurements)

## Decoding settings

The reference uses Knotkit's probability-table distribution, with two random-source values per token draw and one per
reached acceptance check. The length budget can be exhausted by accepted proposals. The runtime uses Transformers 4.57.1
with a constant assistant schedule, the same temperature and vocabulary mask for both models, EOS stopping disabled, and
a final target slot reserved by its candidate generator. A proposal can therefore shrink at the end of the budget. The
hardware comparison fixes the batch size and continuation length at one and 64 tokens, respectively.
[Sampler source](./src/sampler.ts) ·
[Transformers candidate generator at v4.57.1](https://github.com/huggingface/transformers/blob/v4.57.1/src/transformers/generation/candidate_generator.py)

### TinyStories CUDA measurements

The small-model study uses a 260K-parameter TinyStories target with a 512-token vocabulary and a learned n-gram draft.
Training accumulates the target's next-token probabilities on 100 TinyStories training stories. The draft then looks up
a single token by suffix and stops when no entry meets the confidence threshold. It runs without a second model forward
pass.

The two methods use the same target, KV cache implementation, temperature and uniform draws indexed by output position.
The speculative method samples a target token for each row of a causal block and keeps proposals through the last
consecutive match. It commits the sampled target token at the first mismatch or after the last match. A deterministic
draft assigns all its probability to one token, so this procedure implements the same acceptance and residual law. Every
timed pair must agree on all 64 output tokens.

Fetch the pinned checkpoint and tokenizer and the first 100 training stories. The runner checks all SHA-256 digests. Run
these commands from this directory on a Linux x86-64 device with CUDA 12.8 support.

```sh
mkdir -p build/tiny-assets
model=https://huggingface.co/karpathy/tinyllamas/resolve/0bd21da7698eaf29a0d7de3992de8a46ef624add
curl -fL "$model/stories260K/stories260K.bin" -o build/tiny-assets/stories260K.bin
curl -fL "$model/stories260K/tok512.bin" -o build/tiny-assets/tok512.bin
curl -fL 'https://datasets-server.huggingface.co/first-rows?dataset=roneneldan%2FTinyStories&config=default&split=train' \
  -o build/tiny-assets/training.json
uv run --project python --locked python -B python/tiny_study.py \
  --assets build/tiny-assets --config configs/tiny-stories.json --output build/tiny-study
```

Use `--device cpu --smoke` to check the runtime locally. The CPU smoke run skips the held-out comparison.
[TinyLlamas weights](https://huggingface.co/karpathy/tinyllamas/tree/0bd21da7698eaf29a0d7de3992de8a46ef624add/stories260K)
· [TinyStories dataset](https://huggingface.co/datasets/roneneldan/TinyStories) ·
[Study configuration](./configs/tiny-stories.json)

### Qwen CUDA measurements and replay

Use one Linux x86-64 CUDA device with a CUDA 12.8-compatible NVIDIA driver. Run the study on the same device. The Python
environment, pair revisions, artifact hashes and probability tolerances are pinned in the workspace. Preflight checks
tokenizer equivalence, model artifacts, draft throughput, processed probability rows and diagnostic counters before
measurements begin. The proposed pair is Qwen2.5-0.5B-Instruct and Qwen2.5-1.5B-Instruct.
[Frozen model configuration](./configs/frozen.json) · [Draft model](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct) ·
[Target model](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct)

Run these commands from this directory. Use a fresh output directory for a new study. Keep the preflight, development,
selection and holdout JSON files together to replay the comparison. The holdout runner requires the frozen selection
receipt and reserves `holdout.json` alongside it before holdout tokenization.

```sh
uv run --project python --locked python -B python/preflight.py --output build/study/preflight.json
uv run --project python --locked python -B python/measure.py development \
  --preflight build/study/preflight.json --output build/study/development.json
bun --conditions=@knotkit/source analysis/report.ts freeze \
  build/study/preflight.json build/study/development.json build/study/selection.json
uv run --project python --locked python -B python/measure.py holdout \
  --preflight build/study/preflight.json \
  --development build/study/development.json --selection build/study/selection.json
bun --conditions=@knotkit/source analysis/report.ts replay \
  build/study/preflight.json build/study/development.json build/study/selection.json build/study/holdout.json \
  > build/study/report.json
```

Each split has 32 prompts across prose, code, math and multilingual text. Both models receive the same raw tokenized
prompt. Each prompt and seed defines one block containing target-only and draft lengths 2, 4 and 6 in a reproducibly
randomized order. Primary wall time includes prefill and decode after tokenization. Peak allocator memory includes both
resident models. A second pass records forward calls, acceptance, CUDA phase timings and the per-trial diagnostic
overhead. Shared seeds control the workload. Different decoding methods consume different random draws.

Development selects the lowest median paired speculative-to-target latency ratio, with the shorter length winning ties.
The frozen holdout statistic is one minus that median ratio. The 95% percentile interval resamples prompts within each
stratum and carries all seeds and methods along with each prompt. A lower bound of at least 5% indicates a practically
useful improvement. An upper bound below 5% indicates a practical shortfall. The full holdout sweep is descriptive.
[Runtime settings](./configs/runtime.json) · [Analysis](./analysis/statistics.ts)

## Correctness

The rational fixture has three tokens, 13 prefix-dependent rows and 27 full continuations. The independent bigint oracle
compares each complete sequence mass with the direct target law at draft lengths 1, 2 and 3. The biased control replaces
the residual with the full target row and changes the mass of `[0,0,0]` from `1/64` to `37/1024` at draft length 2.
Scripted tests exercise the production sampler's rejection, residual, bonus and budget paths.
[Exact oracle](./__tests__/dataset/oracle.test.ts) · [Scripted paths](./__tests__/dataset/sampler-conformance.test.ts)

The exact-arithmetic argument applies to conditional probability rows. The seeded chi-square diagnostic describes
binary64 behavior on one finite fixture. The preflight comparison measures the effect of block and sequential model
kernels under a pinned precision on the selected device. [Diagnostic results](./docs/RESULTS.md)

## Benchmarks

These figures are historical. Re-run the benchmark on the target hardware before using them for a runtime decision.

```sh
bun --bun run --filter @knotkit/problem-speculative-decoding bench
```

The CPU benchmark compares target-only and draft lengths 2, 4 and 6 using a deterministic three-token workload, 64
output tokens and seed `20261119`. It was smoke-tested on an Apple M1 Pro with Bun 1.4.4. The workload uses in-memory
rows and measures reference sampler work.

## Layout

- `src/` contains the reference sampler and validators for recorded trials.
- `fixtures/` and `__tests__/` contain the rational oracle, scripted trials, synthetic trace and benchmarks.
- `configs/` pins the pair, the corpus and the study settings.
- `python/` holds the locked Transformers runtime, preflight and CUDA measurement runner.
- `analysis/` freezes the development selection and replays holdout aggregates from the recorded rows.

## License

[MIT](../../LICENSE)

from __future__ import annotations

import argparse
import hashlib
import json
import math
from dataclasses import replace
from pathlib import Path
from statistics import median

import torch
from run_generation import CONFIG_DIR, load_runtime, read_json, sha256_file
from transformers.cache_utils import DynamicCache

MEASUREMENT_RUNNER = Path(__file__).with_name("measure.py")


def _prompt_hash(prompts):
    encoded = json.dumps(
        prompts, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    ).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def tokenize_split(runtime, prompts):
    """Check every prompt against both tokenizers before measuring its split."""
    prepared = {}
    for prompt in prompts:
        inputs = runtime.tokenize(prompt["text"])
        ids = runtime.token_ids(inputs)
        draft_ids = runtime.draft_tokenizer(prompt["text"])["input_ids"]
        if not ids or ids != draft_ids:
            raise RuntimeError(
                f"Draft and target prompt tokenization differ: {prompt['id']}"
            )
        if len(ids) + runtime.settings["continuationLimit"] > min(
            runtime.target.config.max_position_embeddings,
            runtime.draft.config.max_position_embeddings,
        ):
            raise RuntimeError(
                f"Prompt plus continuation exceeds the shared context: {prompt['id']}"
            )
        if prompt["id"] in prepared:
            raise RuntimeError(f"Repeated prompt ID: {prompt['id']}")
        prepared[prompt["id"]] = inputs
    return prepared


@torch.inference_mode()
def compare_probability_rows(runtime, prefix, candidates, *, cached):
    """Compare teacher-forced target rows along the identical prefix and candidate path."""
    processors = runtime.logits_processors()

    def forward(ids, cache, keep=1):
        length = cache.get_seq_length() + ids.shape[-1]
        return runtime.target(
            input_ids=ids,
            attention_mask=torch.ones(
                (1, length), dtype=torch.long, device=runtime.device
            ),
            past_key_values=cache,
            use_cache=True,
            logits_to_keep=keep,
        )

    def probabilities(history, logits):
        return processors(history, logits.float()).softmax(dim=-1)

    block_cache = DynamicCache()
    if cached:
        block_cache = forward(prefix[:, :-1], block_cache).past_key_values
        block_input = torch.cat((prefix[:, -1:], candidates), dim=-1)
    else:
        block_input = torch.cat((prefix, candidates), dim=-1)
    block_logits = forward(block_input, block_cache, candidates.shape[-1] + 1).logits

    sequential = forward(prefix, DynamicCache())
    history = prefix
    absolute_deltas = []
    total_variations = []
    for i in range(candidates.shape[-1] + 1):
        expected = probabilities(history, sequential.logits[:, -1, :])
        observed = probabilities(history, block_logits[:, i, :])
        if not torch.isfinite(expected).all() or not torch.isfinite(observed).all():
            raise RuntimeError("Target distribution has non-finite probabilities")
        delta = (expected - observed).abs()
        absolute_deltas.append(delta.max().item())
        total_variations.append((0.5 * delta.sum()).item())
        if i < candidates.shape[-1]:
            next_token = candidates[:, i : i + 1]
            sequential = forward(next_token, sequential.past_key_values)
            history = torch.cat((history, next_token), dim=-1)

    return {
        "checkedRows": len(absolute_deltas),
        "maxAbsoluteDelta": max(absolute_deltas),
        "maxTotalVariation": max(total_variations),
    }


def _probability_check(runtime, draft_only, prompts, prepared):
    examples = {}
    for prompt in prompts:
        examples.setdefault(prompt["stratum"], prompt["id"])
    width = max(runtime.settings["draftLengths"])
    if not examples or runtime.settings["continuationLimit"] < width * 2:
        raise RuntimeError(
            "Preflight needs development prompts and enough tokens to verify initial and cached blocks"
        )

    checks = []
    for prompt_id in examples.values():
        inputs = prepared[prompt_id]
        continuation = draft_only.run(inputs, runtime.settings["seeds"][0], 0)[
            "outputTokenIds"
        ]
        proposed = torch.tensor([continuation], device=runtime.device)
        prefix = inputs["input_ids"]
        checks.append(
            compare_probability_rows(runtime, prefix, proposed[:, :width], cached=False)
        )
        extended = torch.cat((prefix, proposed[:, :width]), dim=-1)
        checks.append(
            compare_probability_rows(
                runtime, extended, proposed[:, width : 2 * width], cached=True
            )
        )

    return {
        "promptIds": list(examples.values()),
        "checkedRows": sum(check["checkedRows"] for check in checks),
        "maxAbsoluteDelta": max(check["maxAbsoluteDelta"] for check in checks),
        "maxTotalVariation": max(check["maxTotalVariation"] for check in checks),
    }


def _throughput_check(runtime, draft_only, inputs):
    seeds = runtime.settings["seeds"]
    results = {}
    for role, model in (("target", runtime), ("draft", draft_only)):
        model.run(inputs, seeds[0], 0)
        trials = [model.run(inputs, seed, 0) for seed in seeds]
        results[role] = median(
            trial["outputTokens"] * 1000 / trial["elapsedMs"] for trial in trials
        )
    return {
        "targetTokensPerSecond": results["target"],
        "draftTokensPerSecond": results["draft"],
        "draftToTargetRatio": results["draft"] / results["target"],
    }


def _trace_checks(runtime, inputs):
    seed = runtime.settings["seeds"][0]
    checks = []
    for length in [0, *runtime.settings["draftLengths"]]:
        primary = runtime.run(inputs, seed, length)
        diagnostic = runtime.run(inputs, seed, length, diagnostic=True)
        if primary["outputTokenIds"] != diagnostic["outputTokenIds"]:
            raise RuntimeError(
                f"Instrumentation changed the generated continuation at draft length {length}"
            )
        checks.append(
            {
                "outputTokens": diagnostic["outputTokens"],
                "observedControls": diagnostic["observedControls"],
                "counters": diagnostic["counters"],
            }
        )
    return checks


def verify_preflight(runtime, manifest, development_prompts):
    """Require the existing receipt to match the actual device, code, inputs, and frozen gates."""
    if manifest["schemaVersion"] != 1 or manifest["metadata"] != runtime.metadata:
        raise RuntimeError(
            "Preflight identity differs from the active runtime and CUDA device"
        )
    if manifest["preflightSha256"] != sha256_file(__file__):
        raise RuntimeError(
            "Preflight receipt was created with a different preflight implementation"
        )
    if manifest["measurementSha256"] != sha256_file(MEASUREMENT_RUNNER):
        raise RuntimeError(
            "Preflight receipt was created for a different measurement runner"
        )
    if manifest["developmentPromptSha256"] != _prompt_hash(development_prompts):
        raise RuntimeError("Development corpus differs from the preflight receipt")

    probability = manifest["probabilityCheck"]
    if (
        probability["checkedRows"] <= 0
        or not 0
        <= probability["maxAbsoluteDelta"]
        <= runtime.frozen["maxTargetProbabilityDelta"]
        or not 0
        <= probability["maxTotalVariation"]
        <= runtime.frozen["maxTargetTotalVariation"]
    ):
        raise RuntimeError(
            f"Target probability rows exceeded the frozen tolerance: {probability}"
        )
    throughput = manifest["throughputCheck"]
    draft_rate = throughput["draftTokensPerSecond"]
    target_rate = throughput["targetTokensPerSecond"]
    ratio = throughput["draftToTargetRatio"]
    if (
        not math.isfinite(draft_rate)
        or not math.isfinite(target_rate)
        or target_rate <= 0
        or ratio != draft_rate / target_rate
        or ratio < runtime.frozen["minDraftThroughputRatio"]
    ):
        raise RuntimeError(
            f"Draft throughput fell below the frozen floor: {throughput}"
        )

    checks = manifest["traceChecks"]
    lengths = [0, *runtime.settings["draftLengths"]]
    if len(checks) != len(lengths) or any(
        check["observedControls"] != runtime.controls(length)
        or check["outputTokens"] != runtime.settings["continuationLimit"]
        for check, length in zip(checks, lengths, strict=True)
    ):
        raise RuntimeError(
            "Preflight diagnostic controls differ from the frozen methods"
        )


def main():
    parser = argparse.ArgumentParser(
        description="Validate the model pair and record the fixed CUDA environment."
    )
    parser.add_argument("--device-index", type=int, default=0)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    runtime = load_runtime(args.device_index)
    prompts = read_json(CONFIG_DIR / "corpus.json")["development"]
    prepared = tokenize_split(runtime, prompts)
    first_inputs = prepared[prompts[0]["id"]]
    draft_only = replace(runtime, target=runtime.draft)
    manifest = {
        "schemaVersion": 1,
        "metadata": runtime.metadata,
        "preflightSha256": sha256_file(__file__),
        "measurementSha256": sha256_file(MEASUREMENT_RUNNER),
        "developmentPromptSha256": _prompt_hash(prompts),
        "probabilityCheck": _probability_check(runtime, draft_only, prompts, prepared),
        "throughputCheck": _throughput_check(runtime, draft_only, first_inputs),
        "traceChecks": _trace_checks(runtime, first_inputs),
    }
    verify_preflight(runtime, manifest, prompts)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("x", encoding="utf-8") as output:
        json.dump(manifest, output, ensure_ascii=False, indent=2, allow_nan=False)
        output.write("\n")


if __name__ == "__main__":
    main()

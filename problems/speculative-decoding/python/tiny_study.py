"""Train a point-mass draft and compare matched continuations on one device."""

import argparse
import hashlib
import json
import math
import random
import subprocess
from collections import Counter, defaultdict
from pathlib import Path
from statistics import fmean, median
from time import perf_counter_ns

import torch
from tiny_target import (
    MODEL_REVISION,
    TOKENIZER_SHA256,
    WEIGHTS_SHA256,
    Tokenizer,
    load_target,
)
from transformers import DynamicCache
from transformers import __version__ as transformers_version

TRAINING_SHA256 = "3a0b8e883ba53bd398161d197ccff1b3489dbb84ac4eede20b9ba2d3bb9da4b3"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write_json(path, value):
    path.write_text(json.dumps(value, separators=(",", ":"), allow_nan=False) + "\n")


def train_draft(model, tokenizer, training_path, temperature, max_order, device):
    counts = Counter()
    scores = defaultdict(Counter)
    rows = json.loads(training_path.read_bytes())["rows"]
    positions = 0
    for row in rows:
        tokens = tokenizer.encode(row["row"]["text"])[
            : model.config.max_position_embeddings
        ]
        logits = model(torch.tensor([tokens], device=device), use_cache=False).logits[0]
        probabilities = (logits / temperature).softmax(dim=-1)
        values, indices = probabilities.topk(8, dim=-1)
        for index, (weights, choices) in enumerate(
            zip(values.tolist(), indices.tolist(), strict=True)
        ):
            for order in range(1, min(max_order, index + 1) + 1):
                key = tuple(tokens[index + 1 - order : index + 1])
                counts[key] += 1
                scores[key].update(dict(zip(choices, weights, strict=True)))
            positions += 1

    table = {}
    for key in sorted(scores):
        if counts[key] >= 2:
            token, total = min(
                scores[key].items(), key=lambda entry: (-entry[1], entry[0])
            )
            table[key] = (token, round(total / counts[key], 6))
    return table, {
        "documents": len(rows),
        "positions": positions,
        "contexts": len(table),
    }


def propose(history, table, limit, cutoff, max_order):
    suffix = history[-max_order:]
    result = []
    for _ in range(limit):
        for order in range(min(max_order, len(suffix)), 0, -1):
            entry = table.get(tuple(suffix[-order:]))
            if entry is not None and entry[1] >= cutoff:
                token = entry[0]
                result.append(token)
                suffix.append(token)
                break
        else:
            break
    return result


def sample(logits, uniforms, temperature):
    cdf = (logits / temperature).softmax(dim=-1).cumsum(dim=-1)
    return torch.searchsorted(cdf, uniforms, right=True).clamp_max_(
        logits.shape[-1] - 1
    )


def generate(model, prefix, prefix_tensor, uniforms, temperature, *, draft=None):
    cache = DynamicCache()
    model(input_ids=prefix_tensor[:, :-1], past_key_values=cache, logits_to_keep=1)
    current = prefix_tensor[:, -1:]
    device = current.device
    output = []
    history = list(prefix)
    calls = proposed = accepted = committed = 0
    while committed < uniforms.shape[0]:
        proposals = []
        if draft is not None:
            table, width, cutoff, max_order = draft
            proposals = propose(
                history,
                table,
                min(width, uniforms.shape[0] - committed - 1),
                cutoff,
                max_order,
            )
        inputs = current
        if proposals:
            inputs = torch.tensor([[history[-1], *proposals]], device=device)
        rows = model(input_ids=inputs, past_key_values=cache).logits[0]
        choices = sample(
            rows, uniforms[committed : committed + rows.shape[0]], temperature
        )
        calls += 1

        if draft is None:
            current = choices
            output.append(choices)
            committed += 1
            continue

        tokens = choices[:, 0].tolist()
        matched = 0
        for guess, token in zip(proposals, tokens):
            if guess != token:
                break
            matched += 1
        if matched < len(proposals):
            cache.crop(len(prefix) + committed + matched)
        committed_tokens = tokens[: matched + 1]
        history.extend(committed_tokens)
        current = choices[matched : matched + 1]
        committed += len(committed_tokens)
        proposed += len(proposals)
        accepted += matched

    tokens = (
        torch.cat(output)[:, 0].tolist() if draft is None else history[len(prefix) :]
    )
    return tokens, {"target_calls": calls, "proposed": proposed, "accepted": accepted}


def preflight(model, prefix, device, temperature):
    continuation = [407, 261, 378, 432, 261, 280, 294, 261]
    inputs = torch.tensor([prefix + continuation], device=device)
    cache = DynamicCache()
    model(input_ids=inputs[:, : len(prefix)], past_key_values=cache, logits_to_keep=1)
    blocked = model(input_ids=inputs[:, len(prefix) :], past_key_values=cache).logits
    cache.crop(len(prefix))
    sequential = torch.cat(
        [
            model(input_ids=inputs[:, index : index + 1], past_key_values=cache).logits
            for index in range(len(prefix), inputs.shape[1])
        ],
        dim=1,
    )
    difference = (
        ((blocked / temperature).softmax(-1) - (sequential / temperature).softmax(-1))
        .abs()
        .max()
        .item()
    )
    if difference > 2e-5:
        raise ValueError(f"Blocked target probabilities differ by {difference}")
    if cache.get_seq_length() != inputs.shape[1]:
        raise ValueError("Cache length differs after rollback")
    return difference


def measure(model, tokenizer, prompts, config, table, candidates, device):
    rows = []
    random_order = random.Random(config["order_seed"])
    synchronize = torch.cuda.synchronize if device == "cuda" else lambda: None
    temperature = config["temperature"]

    def timed(prefix, prefix_tensor, uniforms, draft):
        synchronize()
        start = perf_counter_ns()
        tokens, counts = generate(
            model, prefix, prefix_tensor, uniforms, temperature, draft=draft
        )
        synchronize()
        return {**counts, "elapsed_ns": perf_counter_ns() - start, "tokens": tokens}

    for prompt in prompts:
        prefix = tokenizer.encode(prompt["text"])
        prefix_tensor = torch.tensor([prefix], device=device)
        for seed in config["seeds"]:
            rng = random.Random(seed)
            uniforms = torch.tensor(
                [[rng.random()] for _ in range(config["new_tokens"])], device=device
            )
            ordered = candidates.copy()
            random_order.shuffle(ordered)
            for width, cutoff in ordered:
                draft = (table, width, cutoff, config["max_order"])
                baseline_first = bool(random_order.getrandbits(1))
                if baseline_first:
                    baseline = timed(prefix, prefix_tensor, uniforms, None)
                    speculative = timed(prefix, prefix_tensor, uniforms, draft)
                else:
                    speculative = timed(prefix, prefix_tensor, uniforms, draft)
                    baseline = timed(prefix, prefix_tensor, uniforms, None)
                if speculative["tokens"] != baseline["tokens"]:
                    raise ValueError(
                        f"Token parity failed for {prompt['id']}, seed {seed}, {width}, {cutoff}"
                    )
                tokens = baseline.pop("tokens")
                speculative.pop("tokens")
                rows.append(
                    {
                        "prompt": prompt["id"],
                        "seed": seed,
                        "width": width,
                        "cutoff": cutoff,
                        "baseline_first": baseline_first,
                        "baseline": baseline,
                        "speculative": speculative,
                        "tokens": tokens,
                    }
                )
    return rows


def summarize(rows, seed):
    by_prompt = defaultdict(list)
    for row in rows:
        by_prompt[row["prompt"]].append(
            math.log(row["speculative"]["elapsed_ns"] / row["baseline"]["elapsed_ns"])
        )
    pairs = [fmean(group) for group in by_prompt.values()]
    rng = random.Random(seed)
    bootstrap = sorted(
        1 - math.exp(fmean(rng.choices(pairs, k=len(pairs)))) for _ in range(5000)
    )
    sums = {
        key: sum(row["speculative"][key] for row in rows)
        for key in ("accepted", "proposed", "target_calls")
    }
    return {
        "pairs": len(rows),
        "prompts": len(by_prompt),
        "latency_reduction": 1 - math.exp(fmean(pairs)),
        "latency_reduction_ci95": [bootstrap[125], bootstrap[4874]],
        "baseline_median_ns": median(row["baseline"]["elapsed_ns"] for row in rows),
        "speculative_median_ns": median(
            row["speculative"]["elapsed_ns"] for row in rows
        ),
        "baseline_target_calls": sum(row["baseline"]["target_calls"] for row in rows),
        **sums,
    }


@torch.inference_mode()
def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--assets", type=Path, required=True)
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--device", choices=["cpu", "cuda"], default="cuda")
    parser.add_argument("--smoke", action="store_true")
    args = parser.parse_args()
    config = json.loads(args.config.read_bytes())
    device = args.device
    if device != "cuda" and not args.smoke:
        parser.error("Scored measurements require CUDA")
    torch.set_num_threads(1)
    weights = args.assets / "stories260K.bin"
    tokenizer_path = args.assets / "tok512.bin"
    training = args.assets / "training.json"
    for path, sha256 in (
        (weights, WEIGHTS_SHA256),
        (tokenizer_path, TOKENIZER_SHA256),
        (training, TRAINING_SHA256),
    ):
        if digest(path) != sha256:
            raise ValueError(f"Asset digest mismatch: {path.name}")

    args.output.mkdir(parents=True, exist_ok=True)
    print("Loading and checking the TinyStories target", flush=True)
    model = load_target(weights, device)
    tokenizer = Tokenizer(tokenizer_path, model.config.vocab_size)
    prefix = tokenizer.encode("Once upon a time, a cat")
    difference = preflight(model, prefix, device, config["temperature"])
    metadata = {
        "device": device,
        "model_revision": MODEL_REVISION,
        "weights_sha256": WEIGHTS_SHA256,
        "tokenizer_sha256": TOKENIZER_SHA256,
        "training_sha256": TRAINING_SHA256,
        "config_sha256": digest(args.config),
        "sources": {
            name: digest(Path(__file__).with_name(name))
            for name in ("tiny_study.py", "tiny_target.py", "uv.lock")
        },
        "weights_bytes": weights.stat().st_size,
        "tokenizer_bytes": tokenizer_path.stat().st_size,
        "torch": torch.__version__,
        "transformers": transformers_version,
        "cuda": torch.version.cuda,
        "preflight_max_probability_difference": difference,
    }
    if device == "cuda":
        metadata["gpu"] = subprocess.check_output(
            [
                "nvidia-smi",
                "--query-gpu=name,driver_version,uuid",
                "--format=csv,noheader",
            ],
            text=True,
        ).strip()

    print("Training the n-gram draft from target probabilities", flush=True)
    table, training_stats = train_draft(
        model, tokenizer, training, config["temperature"], config["max_order"], device
    )
    draft_path = args.output / "draft.json"
    write_json(
        draft_path,
        [[*key, token, confidence] for key, (token, confidence) in table.items()],
    )
    metadata["draft_sha256"] = digest(draft_path)
    metadata["draft_bytes"] = draft_path.stat().st_size
    metadata["training"] = training_stats
    write_json(args.output / "metadata.json", metadata)

    candidates = [tuple(candidate) for candidate in config["candidates"]]
    warmup_config = {**config, "seeds": config["seeds"][:1], "new_tokens": 16}
    measure(
        model,
        tokenizer,
        config["development"][:1],
        warmup_config,
        table,
        candidates,
        device,
    )
    print("Measuring development pairs", flush=True)
    if args.smoke:
        config = {
            **config,
            "development": config["development"][:1],
            "seeds": config["seeds"][:1],
        }
    development = measure(
        model, tokenizer, config["development"], config, table, candidates, device
    )
    write_json(args.output / "development.json", development)
    scores = []
    for width, cutoff in candidates:
        matching = [
            row
            for row in development
            if row["width"] == width and row["cutoff"] == cutoff
        ]
        scores.append(
            {
                "width": width,
                "cutoff": cutoff,
                **summarize(matching, config["bootstrap_seed"]),
            }
        )
    selected = max(scores, key=lambda score: score["latency_reduction"])
    selection = {
        "development_sha256": digest(args.output / "development.json"),
        "scores": scores,
        "selected": selected,
    }
    write_json(args.output / "selection.json", selection)
    print(json.dumps(selection), flush=True)

    if (
        args.smoke
        or selected["latency_reduction_ci95"][0] < config["minimum_latency_reduction"]
    ):
        return
    print("Opening the held-out prompts", flush=True)
    holdout = measure(
        model,
        tokenizer,
        config["holdout"],
        config,
        table,
        [(selected["width"], selected["cutoff"])],
        device,
    )
    write_json(args.output / "holdout.json", holdout)
    report = summarize(holdout, config["bootstrap_seed"])
    report["passed"] = (
        report["latency_reduction_ci95"][0] >= config["minimum_latency_reduction"]
    )
    write_json(args.output / "report.json", report)
    print(json.dumps(report), flush=True)


if __name__ == "__main__":
    main()

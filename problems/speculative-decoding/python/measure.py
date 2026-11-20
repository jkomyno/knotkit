"""Measure complete randomized blocks on the CUDA device identified by preflight."""

import argparse
import hashlib
import json
import os
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONFIGS = ROOT / "configs"


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def trial_id(prompt_id, seed, draft_length):
    return f"{prompt_id}/{seed}/{draft_length}"


def method_order(prompt_id, seed, methods, order_seed):
    return sorted(
        methods,
        key=lambda method: sha256(
            f"{order_seed}/{trial_id(prompt_id, seed, method)}".encode()
        ),
    )


def measure(runtime, prompts, inputs, settings, configuration_id):
    """Warm up and collect primary wall times before enabling diagnostic hooks."""
    methods = [0, *settings["draftLengths"]]
    trials = [
        {
            "id": trial_id(prompt["id"], seed, method),
            "configurationId": configuration_id,
            "promptId": prompt["id"],
            "promptSha256": sha256(prompt["text"].encode()),
            "stratum": prompt["stratum"],
            "seed": seed,
            "order": order,
            "draftLength": method,
            "controls": runtime.controls(method),
        }
        for prompt in prompts
        for seed in settings["seeds"]
        for order, method in enumerate(
            method_order(prompt["id"], seed, methods, settings["orderSeed"])
        )
    ]
    warmup = inputs[prompts[0]["id"]]
    warmup_seed = settings["seeds"][0]
    for diagnostic, field in ((False, "primary"), (True, "diagnostic")):
        for method in methods:
            runtime.run(warmup, warmup_seed, method, diagnostic=diagnostic)
        runtime.synchronize()
        print(f"Collecting {len(trials)} {field} trials", flush=True)
        for row in trials:
            result = runtime.run(
                inputs[row["promptId"]],
                row["seed"],
                row["draftLength"],
                diagnostic=diagnostic,
            )
            if diagnostic and result.pop("observedControls") != row["controls"]:
                raise RuntimeError(f"Observed controls differ for trial {row['id']}.")
            row[field] = result
    return trials


def read_selection(path, development, configuration_id, corpus_sha256, methods):
    selection_bytes = path.read_bytes()
    original_bytes = development.read_bytes()
    selection = json.loads(selection_bytes)
    original = json.loads(original_bytes)
    common = {
        "schemaVersion": 1,
        "configurationId": configuration_id,
        "corpusSha256": corpus_sha256,
    }
    if (
        any(
            selection.get(key) != value or original.get(key) != value
            for key, value in common.items()
        )
        or selection.get("developmentSha256") != sha256(original_bytes)
        or selection.get("draftLength") not in methods
        or original.get("split") != "development"
    ):
        raise ValueError(
            "Holdout selection does not match the development measurement and frozen inputs."
        )
    return sha256(selection_bytes)


def write_result(path, result):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as stream:
        temporary = Path(stream.name)
        try:
            json.dump(
                result,
                stream,
                ensure_ascii=False,
                allow_nan=False,
                separators=(",", ":"),
            )
            stream.write("\n")
            stream.flush()
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("split", choices=("development", "holdout"))
    parser.add_argument("--preflight", type=Path, required=True)
    parser.add_argument("--output", type=Path, help="Development result path")
    parser.add_argument("--selection", type=Path)
    parser.add_argument("--development", type=Path)
    parser.add_argument("--device", type=int, default=0)
    args = parser.parse_args()

    if args.split == "holdout":
        if (
            args.selection is None
            or args.development is None
            or args.output is not None
        ):
            parser.error(
                "Holdout requires --selection and --development and writes beside the selection."
            )
        output = args.selection.resolve().with_name("holdout.json")
    else:
        if (
            args.output is None
            or args.selection is not None
            or args.development is not None
        ):
            parser.error("Development requires --output.")
        output = args.output

    from preflight import tokenize_split, verify_preflight
    from run_generation import load_runtime

    preflight_bytes = args.preflight.read_bytes()
    configuration_id = sha256(preflight_bytes)
    corpus_bytes = (CONFIGS / "corpus.json").read_bytes()
    corpus_sha256 = sha256(corpus_bytes)
    if corpus_sha256 != (CONFIGS / "corpus.sha256").read_text().strip():
        raise ValueError("Corpus bytes differ from the frozen inventory.")
    settings_bytes = (CONFIGS / "runtime.json").read_bytes()
    settings = json.loads(settings_bytes)
    receipt = json.loads(preflight_bytes)
    if sha256(settings_bytes) != receipt["metadata"]["configSha256"]:
        raise ValueError("Measurement settings differ from the preflight receipt.")

    selection_sha256 = None
    if args.split == "holdout":
        selection_sha256 = read_selection(
            args.selection,
            args.development,
            configuration_id,
            corpus_sha256,
            settings["draftLengths"],
        )

    runtime = load_runtime(device_index=args.device)
    corpus = json.loads(corpus_bytes)
    verify_preflight(runtime, receipt, corpus["development"])
    output.parent.mkdir(parents=True, exist_ok=True)
    # Reserve the result before tokenizing holdout. A failed attempt stays visible.
    with output.open("x") as stream:
        json.dump(
            {"schemaVersion": 1, "split": args.split, "status": "incomplete"}, stream
        )

    prompts = corpus[args.split]
    inputs = tokenize_split(runtime, prompts)
    rows = measure(runtime, prompts, inputs, settings, configuration_id)
    write_result(
        output,
        {
            "schemaVersion": 1,
            "split": args.split,
            "configurationId": configuration_id,
            "corpusSha256": corpus_sha256,
            "selectionSha256": selection_sha256,
            "rows": rows,
        },
    )


if __name__ == "__main__":
    main()

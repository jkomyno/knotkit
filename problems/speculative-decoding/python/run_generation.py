from __future__ import annotations

import csv
import hashlib
import json
import platform
import subprocess
from contextlib import ExitStack, nullcontext
from copy import deepcopy
from dataclasses import dataclass
from pathlib import Path
from time import perf_counter_ns
from unittest.mock import patch

import torch
import transformers
from huggingface_hub import snapshot_download
from transformers import AutoModelForCausalLM, AutoTokenizer, GenerationConfig
from transformers.generation.candidate_generator import AssistedCandidateGenerator
from transformers.generation.logits_process import (
    LogitsProcessorList,
    SuppressTokensLogitsProcessor,
    TemperatureLogitsWarper,
)

PYTHON_DIR = Path(__file__).resolve().parent
CONFIG_DIR = PYTHON_DIR.parent / "configs"


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def sha256_file(path):
    with Path(path).open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def _device_metadata(device):
    properties = torch.cuda.get_device_properties(device)
    uuid = f"GPU-{properties.uuid}"
    fields = (
        "uuid",
        "driver_version",
        "pci.bus_id",
        "power.limit",
        "clocks.applications.graphics",
        "clocks.applications.memory",
        "clocks.max.graphics",
        "clocks.max.memory",
    )
    result = subprocess.run(
        [
            "nvidia-smi",
            "-i",
            uuid,
            f"--query-gpu={','.join(fields)}",
            "--format=csv,noheader,nounits",
        ],
        check=True,
        capture_output=True,
        text=True,
        timeout=20,
    )
    (row,) = csv.reader(result.stdout.splitlines(), skipinitialspace=True)
    (
        observed_uuid,
        driver,
        pci_bus_id,
        power,
        graphics,
        memory,
        max_graphics,
        max_memory,
    ) = row
    if observed_uuid.lower() != uuid.lower() or not driver[0].isdigit():
        raise RuntimeError("nvidia-smi did not identify the selected CUDA device")

    def number(value):
        unavailable = {
            "n/a",
            "not supported",
            "requested functionality has been deprecated",
        }
        if value.strip().strip("[]").casefold() in unavailable:
            return None
        return float(value)

    graphics = number(graphics)
    memory = number(memory)
    return {
        "cudaIndex": device.index,
        "name": properties.name,
        "uuid": observed_uuid,
        "driverVersion": driver,
        "pciBusId": pci_bus_id,
        "computeCapability": [properties.major, properties.minor],
        "totalMemoryBytes": properties.total_memory,
        "powerLimitWatts": number(power),
        "graphicsClockMHz": graphics if graphics is not None else number(max_graphics),
        "memoryClockMHz": memory if memory is not None else number(max_memory),
    }


def _verify_hash(path, expected):
    if sha256_file(path) != expected:
        raise RuntimeError(f"Pinned artifact hash differs: {path.name}")


def load_pair_assets(frozen, *, include_weights=False):
    """Resolve named model revisions and validate the shared tokenizer and Apache license."""
    assets = frozen["assetSha256"]
    files = [*assets, "config.json"]
    if include_weights:
        files.append("model.safetensors")
    paths = {}
    tokenizers = {}
    model_special_ids = {}
    for role in ("draft", "target"):
        model = frozen[role]
        path = Path(
            snapshot_download(
                repo_id=model["repository"],
                revision=model["revision"],
                allow_patterns=files,
                token=False,
            )
        )
        if path.name != model["revision"]:
            raise RuntimeError(
                f"Snapshot for {role} differs from the pinned model revision"
            )
        for name, expected in assets.items():
            _verify_hash(path / name, expected)
        _verify_hash(path / "config.json", model["configSha256"])
        if include_weights:
            _verify_hash(path / "model.safetensors", model["weightsSha256"])

        config = read_json(path / "config.json")
        if (
            config["architectures"] != ["Qwen2ForCausalLM"]
            or config["vocab_size"] != frozen["modelVocabularySize"]
        ):
            raise RuntimeError(
                "Pinned model must be a causal Qwen model with the shared output vocabulary"
            )
        model_special_ids[role] = (config["bos_token_id"], config["eos_token_id"])
        paths[role] = path
        tokenizers[role] = AutoTokenizer.from_pretrained(
            path, use_fast=True, trust_remote_code=False
        )

    target, draft = tokenizers["target"], tokenizers["draft"]
    vocabulary = target.get_vocab()
    if (
        len(vocabulary) != frozen["tokenizerVocabularySize"]
        or vocabulary != draft.get_vocab()
        or target.special_tokens_map != draft.special_tokens_map
        or target.all_special_ids != draft.all_special_ids
        or model_special_ids["draft"] != model_special_ids["target"]
    ):
        raise RuntimeError(
            "Draft and target tokenizer vocabulary or special tokens differ"
        )
    output_vocabulary = set(range(frozen["modelVocabularySize"]))
    token_ids = set(vocabulary.values())
    if len(vocabulary) != len(token_ids) or not token_ids <= output_vocabulary:
        raise RuntimeError(
            "The tokenizer must map injectively into the shared model output vocabulary"
        )
    return paths, tokenizers, sorted(output_vocabulary - token_ids)


def _timestamp(device):
    if device.type == "cuda":
        event = torch.cuda.Event(enable_timing=True)
        event.record()
        return event
    return perf_counter_ns()


def _milliseconds(start, end):
    if isinstance(start, int):
        return (end - start) / 1_000_000
    return start.elapsed_time(end)


class _Diagnostics:
    """Collect forward timings and resolved generation controls only on diagnostic passes."""

    def __init__(self, runtime, stack, draft_length):
        self.runtime = runtime
        self.controls = runtime.controls(draft_length)
        self.rounds = []
        self.forward_times = {"target": [], "draft": []}
        self.resolved = set()
        self._watch_model(stack, "target", runtime.target)
        if draft_length:
            self._watch_model(stack, "draft", runtime.draft)
            self._watch_candidates(stack, runtime.target)

    def _watch_model(self, stack, role, model):
        def before_forward(_model, _args):
            times.append([_timestamp(self.runtime.device)])

        def after_forward(_model, _args, _output):
            times[-1].append(_timestamp(self.runtime.device))

        def logits_processors(generation_config, *args, **kwargs):
            processors = get_processors(generation_config, *args, **kwargs)
            names = [type(processor).__name__ for processor in processors]
            if (
                generation_config.temperature != 1
                or generation_config.do_sample != self.controls["doSample"]
                or generation_config.top_k != self.controls["topK"]
                or generation_config.top_p != self.controls["topP"]
                or generation_config.eos_token_id != self.controls["eosTokenId"]
                or generation_config.assistant_confidence_threshold != 0
                or (
                    role == "target"
                    and generation_config.max_new_tokens
                    != self.controls["continuationLimit"]
                )
                or names != self.controls["processors"]
                or processors[0].suppress_tokens.tolist() != self.runtime.padding_ids
                or processors[1].temperature != self.controls["temperature"]
            ):
                raise RuntimeError(
                    f"Effective {role} generation controls differ from the frozen settings"
                )
            self.resolved.add(role)
            return processors

        times = self.forward_times[role]
        stack.callback(model.register_forward_pre_hook(before_forward).remove)
        stack.callback(model.register_forward_hook(after_forward).remove)
        get_processors = model._get_logits_processor
        stack.enter_context(
            patch.object(model, "_get_logits_processor", logits_processors)
        )

    def _watch_candidates(self, stack, target):
        def candidate_generator(*args, **kwargs):
            generator = get_generator(*args, **kwargs)
            assistant_config = generator.assistant_model.generation_config
            if (
                type(generator) is not AssistedCandidateGenerator
                or generator.num_assistant_tokens != self.controls["draftLength"]
                or assistant_config.num_assistant_tokens_schedule
                != self.controls["assistantSchedule"]
                or generator.assistant_confidence_threshold
                != self.controls["assistantConfidenceThreshold"]
            ):
                raise RuntimeError(
                    "Resolved candidate generator differs from the frozen assisted settings"
                )
            get_candidates = generator.get_candidates
            update_strategy = generator.update_candidate_strategy
            prefix_length = proposed = 0

            def candidates(input_ids):
                nonlocal prefix_length, proposed
                candidate_ids, candidate_logits = get_candidates(input_ids)
                prefix_length = input_ids.shape[-1]
                proposed = candidate_ids.shape[-1] - prefix_length
                if proposed and (
                    candidate_logits is None or candidate_logits.shape[1] != proposed
                ):
                    raise RuntimeError(
                        "A proposal lacks logits for standard speculative verification"
                    )
                return candidate_ids, candidate_logits

            def update(input_ids, scores, num_matches):
                self.rounds.append(
                    (proposed, num_matches, input_ids.shape[-1] - prefix_length)
                )
                return update_strategy(input_ids, scores, num_matches)

            stack.enter_context(patch.object(generator, "get_candidates", candidates))
            stack.enter_context(
                patch.object(generator, "update_candidate_strategy", update)
            )
            return generator

        get_generator = target._get_candidate_generator
        stack.enter_context(
            patch.object(target, "_get_candidate_generator", candidate_generator)
        )

    def result(self, output_tokens):
        rounds = [
            {"proposed": proposed, "accepted": int(accepted), "emitted": emitted}
            for proposed, accepted, emitted in self.rounds
        ]
        expected = {"target"}
        proposed_total = sum(round_["proposed"] for round_ in rounds)
        if proposed_total:
            expected.add("draft")
        if self.resolved != expected:
            raise RuntimeError(
                "Generation failed to observe the expected model processors"
            )

        remaining = output_tokens
        for round_ in rounds:
            proposed, accepted, emitted = (
                round_["proposed"],
                round_["accepted"],
                round_["emitted"],
            )
            if (
                proposed != min(self.controls["draftLength"], remaining - 1)
                or not 0 <= accepted <= proposed
                or emitted != accepted + 1
                or emitted > remaining
            ):
                raise RuntimeError(
                    "Observed proposal and acceptance disagree with the fixed target-slot policy"
                )
            remaining -= emitted
        target = self.forward_times["target"]
        draft = self.forward_times["draft"]
        if self.controls["draftLength"]:
            if remaining or len(target) != len(rounds) or len(draft) != proposed_total:
                raise RuntimeError(
                    "Assisted forward calls disagree with the recorded rounds"
                )
        elif len(target) != output_tokens or draft or rounds:
            raise RuntimeError(
                "Target-only forward calls disagree with the fixed output length"
            )

        return {
            "targetForwardCalls": len(target),
            "draftForwardCalls": len(draft),
            "rounds": rounds,
            "targetPrefillMs": _milliseconds(*target[0]),
            "targetDecodeMs": sum((_milliseconds(*event) for event in target[1:]), 0.0),
            "draftPrefillMs": _milliseconds(*draft[0]) if draft else 0.0,
            "draftDecodeMs": sum((_milliseconds(*event) for event in draft[1:]), 0.0),
        }


@dataclass
class Runtime:
    device: torch.device
    target: torch.nn.Module
    draft: torch.nn.Module
    tokenizer: object
    draft_tokenizer: object
    settings: dict
    frozen: dict
    metadata: dict
    padding_ids: list[int]

    def tokenize(self, text):
        return dict(self.tokenizer(text, return_tensors="pt").to(self.device))

    def token_ids(self, inputs):
        return inputs["input_ids"][0].tolist()

    def synchronize(self):
        if self.device.type == "cuda":
            torch.cuda.synchronize(self.device)

    def controls(self, draft_length):
        common = (
            "temperature",
            "continuationLimit",
            "doSample",
            "topK",
            "topP",
            "eosTokenId",
            "ensembleWeighting",
            "processors",
        )
        return {
            **{key: self.settings[key] for key in common},
            "draftLength": draft_length,
            "assistantSchedule": self.settings["assistantSchedule"]
            if draft_length
            else None,
            "assistantConfidenceThreshold": self.settings[
                "assistantConfidenceThreshold"
            ]
            if draft_length
            else None,
        }

    def logits_processors(self):
        return LogitsProcessorList(
            [
                SuppressTokensLogitsProcessor(self.padding_ids, device=self.device),
                TemperatureLogitsWarper(self.settings["temperature"]),
            ]
        )

    def _generation_arguments(self, draft_length):
        controls = self.controls(draft_length)
        config = GenerationConfig(
            max_new_tokens=controls["continuationLimit"],
            do_sample=controls["doSample"],
            # 4.57.1 passes the target logits processors to the draft. An explicit
            # processor with a neutral config prevents applying temperature twice.
            temperature=1.0,
            top_k=controls["topK"],
            top_p=controls["topP"],
            bos_token_id=self.target.generation_config.bos_token_id,
            pad_token_id=self.target.generation_config.pad_token_id,
            use_cache=True,
            # Assisted generation selects a full DynamicCache itself. The
            # explicit option selects the same type for the unassisted path.
            cache_implementation=None
            if draft_length
            else self.frozen["cacheImplementation"],
            disable_compile=True,
            assistant_confidence_threshold=0.0,
        )
        if draft_length:
            config.num_assistant_tokens = draft_length
            draft_config = deepcopy(config)
            # The candidate generator initializes its cache and reuses it on later rounds.
            # A model default would reintroduce the implementation when a cache is passed.
            draft_config.cache_implementation = None
            draft_config.num_assistant_tokens_schedule = controls["assistantSchedule"]
            draft_config.assistant_confidence_threshold = controls[
                "assistantConfidenceThreshold"
            ]
            self.draft.generation_config = draft_config
        return {
            "generation_config": config,
            # This kwarg is applied after Transformers falls back to model-default tokens.
            "eos_token_id": controls["eosTokenId"],
            "use_model_defaults": False,
            "logits_processor": self.logits_processors(),
            "assistant_model": self.draft if draft_length else None,
            "synced_gpus": False,
        }

    @torch.inference_mode()
    def run(self, inputs, seed, draft_length, *, diagnostic=False):
        if draft_length not in [0, *self.settings["draftLengths"]]:
            raise ValueError(f"Unsupported draft length: {draft_length}")
        torch.manual_seed(seed)
        is_cuda = self.device.type == "cuda"
        with torch.cuda.device(self.device) if is_cuda else nullcontext():
            arguments = self._generation_arguments(draft_length)
            with ExitStack() as stack:
                trace = _Diagnostics(self, stack, draft_length) if diagnostic else None
                self.synchronize()
                if is_cuda:
                    torch.cuda.reset_peak_memory_stats(self.device)
                start = perf_counter_ns()
                output = self.target.generate(**inputs, **arguments)
                self.synchronize()
                elapsed_ms = _milliseconds(start, perf_counter_ns())
                peak = torch.cuda.max_memory_allocated(self.device) if is_cuda else 0

        tokens = output[0, inputs["input_ids"].shape[-1] :].tolist()
        if len(tokens) != self.settings["continuationLimit"] or set(
            tokens
        ).intersection(self.padding_ids):
            raise RuntimeError(
                "Generation violated the fixed output length or shared tokenizer vocabulary"
            )
        result = {
            "elapsedMs": elapsed_ms,
            "outputTokens": len(tokens),
            "peakAllocatedBytes": peak,
            "outputTokenIds": tokens,
        }
        if trace is not None:
            result["counters"] = trace.result(len(tokens))
            result["observedControls"] = trace.controls
        return result


def load_runtime(device_index=0):
    settings = read_json(CONFIG_DIR / "runtime.json")
    frozen = read_json(CONFIG_DIR / "frozen.json")
    if not torch.cuda.is_available():
        raise RuntimeError("The pinned study requires a CUDA device")
    if not 0 <= device_index < torch.cuda.device_count():
        raise ValueError(f"Invalid CUDA device index: {device_index}")
    versions = {
        "python": platform.python_version(),
        "torch": torch.__version__.split("+", 1)[0],
        "transformers": transformers.__version__,
        "cuda": torch.version.cuda,
    }
    if any(actual != frozen[key] for key, actual in versions.items()):
        raise RuntimeError(f"Runtime versions differ from frozen settings: {versions}")

    device = torch.device("cuda", device_index)
    torch.cuda.set_device(device)
    if frozen["precision"] == "bfloat16" and not torch.cuda.is_bf16_supported(
        including_emulation=False
    ):
        raise RuntimeError("The frozen study requires native CUDA bfloat16")
    torch.backends.cuda.matmul.allow_tf32 = False
    torch.backends.cudnn.allow_tf32 = False
    metadata = {
        **versions,
        "device": _device_metadata(device),
        "precision": frozen["precision"],
        "attention": frozen["attention"],
        "cacheImplementation": frozen["cacheImplementation"],
        "modelRevisions": {
            role: frozen[role]["revision"] for role in ("draft", "target")
        },
        "configSha256": sha256_file(CONFIG_DIR / "runtime.json"),
        "frozenSha256": sha256_file(CONFIG_DIR / "frozen.json"),
        "lockSha256": sha256_file(PYTHON_DIR / "uv.lock"),
        "adapterSha256": sha256_file(__file__),
    }

    paths, tokenizers, padding_ids = load_pair_assets(frozen, include_weights=True)
    models = {}
    dtype = getattr(torch, frozen["precision"])
    for role, path in paths.items():
        models[role] = (
            AutoModelForCausalLM.from_pretrained(
                path,
                dtype=dtype,
                attn_implementation=frozen["attention"],
                use_safetensors=True,
                trust_remote_code=False,
            )
            .to(device)
            .eval()
        )
        if (
            models[role].dtype != dtype
            or models[role].device != device
            or models[role].config._attn_implementation != frozen["attention"]
        ):
            raise RuntimeError(
                f"Unexpected model dtype, device, or attention implementation for {role}"
            )
    return Runtime(
        device,
        models["target"],
        models["draft"],
        tokenizers["target"],
        tokenizers["draft"],
        settings,
        frozen,
        metadata,
        padding_ids,
    )

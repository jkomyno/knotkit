import unittest
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import patch

import torch
from preflight import compare_probability_rows
from run_generation import CONFIG_DIR, Runtime, _device_metadata, read_json
from transformers import Qwen2Config, Qwen2ForCausalLM


class DeviceMetadataTest(unittest.TestCase):
    def test_deprecated_application_clock_fields_fall_back_to_device_maxima(self):
        uuid = "f9cf953b-13d0-4d3b-aced-705a95a7ffd3"
        properties = SimpleNamespace(
            uuid=uuid, name="NVIDIA A10", major=8, minor=6, total_memory=24 * 2**30
        )
        removed = "[Requested functionality has been deprecated]"
        result = SimpleNamespace(
            stdout=f"GPU-{uuid}, 580.95.05, 00000000:01:00.0, 150, {removed}, {removed}, 1695, 6251\n"
        )
        with (
            patch(
                "run_generation.torch.cuda.get_device_properties",
                return_value=properties,
            ),
            patch("run_generation.subprocess.run", return_value=result),
        ):
            metadata = _device_metadata(torch.device("cuda", 0))
        self.assertEqual(metadata["powerLimitWatts"], 150)
        self.assertEqual(metadata["graphicsClockMHz"], 1695)
        self.assertEqual(metadata["memoryClockMHz"], 6251)


class RuntimeTests(unittest.TestCase):
    def setUp(self):
        torch.manual_seed(3)
        config = Qwen2Config(
            vocab_size=16,
            hidden_size=16,
            intermediate_size=32,
            num_hidden_layers=1,
            num_attention_heads=2,
            num_key_value_heads=2,
            bos_token_id=1,
            eos_token_id=2,
            pad_token_id=0,
        )
        target = Qwen2ForCausalLM(config).eval()
        draft = deepcopy(target)
        settings = read_json(CONFIG_DIR / "runtime.json")
        settings["continuationLimit"] = 4
        frozen = read_json(CONFIG_DIR / "frozen.json")
        self.runtime = Runtime(
            device=torch.device("cpu"),
            target=target,
            draft=draft,
            tokenizer=None,
            draft_tokenizer=None,
            settings=settings,
            frozen=frozen,
            metadata={},
            padding_ids=[14, 15],
        )
        self.inputs = {
            "input_ids": torch.tensor([[1, 3]]),
            "attention_mask": torch.ones((1, 2), dtype=torch.long),
        }

    def test_fixed_budget_even_when_every_output_is_eos(self):
        runtime = self.runtime
        runtime.settings["continuationLimit"] = 7
        model_config = runtime.target.config
        runtime.padding_ids = [
            token
            for token in range(model_config.vocab_size)
            if token != model_config.eos_token_id
        ]

        baseline = runtime.run(self.inputs, 7, 0, diagnostic=True)
        primary = runtime.run(self.inputs, 7, 2)
        diagnostic = runtime.run(self.inputs, 7, 2, diagnostic=True)
        after_diagnostic = runtime.run(self.inputs, 7, 2)

        self.assertEqual(baseline["outputTokenIds"], [2] * 7)
        self.assertEqual(baseline["counters"]["targetForwardCalls"], 7)
        self.assertEqual(baseline["counters"]["draftForwardCalls"], 0)
        self.assertEqual(primary["outputTokenIds"], [2] * 7)
        self.assertEqual(diagnostic["outputTokenIds"], primary["outputTokenIds"])
        self.assertEqual(after_diagnostic["outputTokenIds"], primary["outputTokenIds"])
        self.assertNotIn("counters", primary)
        self.assertNotIn("counters", after_diagnostic)
        self.assertEqual(
            diagnostic["counters"]["rounds"],
            [
                {"proposed": 2, "accepted": 2, "emitted": 3},
                {"proposed": 2, "accepted": 2, "emitted": 3},
                {"proposed": 0, "accepted": 0, "emitted": 1},
            ],
        )
        self.assertEqual(diagnostic["counters"]["targetForwardCalls"], 3)
        self.assertEqual(diagnostic["counters"]["draftForwardCalls"], 4)
        self.assertEqual(diagnostic["observedControls"], runtime.controls(2))

    def test_teacher_forced_probability_rows_align_for_initial_and_cached_blocks(self):
        for cached in (False, True):
            with self.subTest(cached=cached):
                result = compare_probability_rows(
                    self.runtime,
                    self.inputs["input_ids"],
                    torch.tensor([[4, 6]]),
                    cached=cached,
                )
                self.assertEqual(result["checkedRows"], 3)
                self.assertLess(result["maxAbsoluteDelta"], 1e-6)
                self.assertLess(result["maxTotalVariation"], 1e-6)


if __name__ == "__main__":
    unittest.main()

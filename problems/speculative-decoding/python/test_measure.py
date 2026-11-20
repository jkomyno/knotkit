import unittest

from measure import measure, method_order


class DryRun:
    def __init__(self):
        self.events = []

    def controls(self, method):
        return {"draftLength": method}

    def run(self, inputs, seed, draft_length, *, diagnostic=False):
        self.events.append((inputs, seed, draft_length, diagnostic))
        result = {"outputTokens": 64, "elapsedMs": 10 if diagnostic else 8}
        if diagnostic:
            result["observedControls"] = self.controls(draft_length)
        return result

    def synchronize(self):
        self.events.append("synchronize")


class MeasurementTest(unittest.TestCase):
    def test_warms_each_mode_then_collects_replayable_primary_and_diagnostic_passes(
        self,
    ):
        runtime = DryRun()
        prompt_id = "development-prose-01"
        prompts = [{"id": prompt_id, "stratum": "prose", "text": "Dry-run prompt."}]
        settings = {
            "draftLengths": [2, 4, 6],
            "seeds": [1729, 2718],
            "orderSeed": 81173,
        }
        trials = measure(
            runtime, prompts, {prompt_id: "tokenized"}, settings, "configuration"
        )
        expected_methods = [4, 0, 2, 6, 4, 2, 6, 0]
        self.assertEqual([trial["draftLength"] for trial in trials], expected_methods)
        self.assertEqual(len({trial["id"] for trial in trials}), 8)
        self.assertEqual([trial["order"] for trial in trials], list(range(4)) * 2)
        self.assertTrue(
            all(trial["configurationId"] == "configuration" for trial in trials)
        )
        self.assertTrue(
            all(
                trial["diagnostic"]["elapsedMs"] - trial["primary"]["elapsedMs"] == 2
                for trial in trials
            )
        )

        expected = []
        for diagnostic in (False, True):
            expected.extend(
                ("tokenized", 1729, method, diagnostic) for method in (0, 2, 4, 6)
            )
            expected.append("synchronize")
            expected.extend(
                ("tokenized", seed, method, diagnostic)
                for seed in (1729, 2718)
                for method in method_order(prompt_id, seed, [0, 2, 4, 6], 81173)
            )
        self.assertEqual(runtime.events, expected)


if __name__ == "__main__":
    unittest.main()

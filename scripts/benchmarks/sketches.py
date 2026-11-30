"""Plot admitted string-query comparisons from the scalar sketch evaluation."""

import argparse
import json
import subprocess
import tomllib
from pathlib import Path
from tempfile import TemporaryDirectory

from report import ROOT, save_and_render

CASES = {
    "split-block-bloom-filter": (
        "Bloom filter membership",
        "32 known-key queries after inserting 256 strings",
    ),
    "hyperloglog": (
        "HyperLogLog cardinality",
        "Estimate cardinality from 1,024 registers after inserting 256 strings",
    ),
    "count-min-sketch": (
        "Count-Min Sketch frequency",
        "32 frequency queries after inserting 256 strings",
    ),
}
ACCURACY_METRICS = {
    "false-positive-rate": "False-positive rate",
    "relative-error": "Relative cardinality error",
    "normalized-overestimate": "Maximum overestimate as a share of the accuracy stream",
}


def project(records):
    workloads = []
    exclusions = []
    for family, (title, detail) in CASES.items():
        case = f"{family}/string/default-v1"
        contenders = [
            record
            for record in records
            if record["caseId"] == case and record["operation"] == "query"
        ]
        pair = {record["implementation"]: record for record in contenders}
        if len(contenders) != 2 or pair.keys() != {"knotkit", "bloom-filters"}:
            raise ValueError(f"Missing or duplicate query contenders for {case}")
        excluded = [record for record in contenders if not record["admitted"]]
        if excluded:
            for record in excluded:
                exclusions.append(
                    {
                        "caseId": case,
                        "implementation": record["implementationRevision"],
                        "reason": record["invalidReason"],
                        "accuracy": record["accuracy"],
                    }
                )
                print(
                    f"{case} excluded for {record['implementation']}. {record['invalidReason']}."
                )
            continue

        knotkit = pair["knotkit"]
        baseline = pair["bloom-filters"]
        knotkit_accuracy = knotkit["accuracy"]
        baseline_accuracy = baseline["accuracy"]
        if (
            knotkit_accuracy["metric"] != baseline_accuracy["metric"]
            or knotkit_accuracy["targetMaximum"] != baseline_accuracy["targetMaximum"]
        ):
            raise ValueError(f"Accuracy criteria differ for {case}")
        metric = ACCURACY_METRICS[knotkit_accuracy["metric"]]
        ceiling = knotkit_accuracy["targetMaximum"]
        workloads.append(
            {
                "title": title,
                "detail": (
                    f"{detail}. {metric} was {knotkit_accuracy['observed']:.2%} for Knotkit "
                    f"and {baseline_accuracy['observed']:.2%} for the baseline "
                    f"against a {ceiling:.0%} ceiling."
                ),
                "caseId": case,
                "configuration": knotkit["configuration"],
                "timedBoundary": knotkit["timedBoundary"],
                "rows": [
                    {
                        "label": "Knotkit"
                        if record is knotkit
                        else record["implementationRevision"],
                        "baseline": record is baseline,
                        "milliseconds": [
                            sample / 1_000_000 for sample in record["samples"]
                        ],
                        "accuracy": record["accuracy"],
                    }
                    for record in (knotkit, baseline)
                ],
            }
        )

    if not workloads:
        raise ValueError("No sketch query pair met the accuracy and timing criteria")
    source = next(record for record in records if record["implementation"] == "knotkit")
    environment = source["environment"]
    return {
        "runtime": environment["runtimeVersion"],
        "machine": f"{environment['cpu']} · {environment['os']}",
        "revision": source["implementationRevision"],
        "repeats": len(source["samples"]),
        "repetitionLabel": "measured batches",
        "unit": "operation",
        "exclusions": exclusions,
        "comparisons": [
            {
                "id": "scalar-sketch",
                "title": "Scalar sketch queries",
                "workloads": workloads,
            }
        ],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--output", type=Path, default=ROOT / "evidence/benchmarks/sketch-results.json"
    )
    args = parser.parse_args()
    pinned = tomllib.loads((ROOT / ".mise.toml").read_text(encoding="utf-8"))["tools"][
        "bun"
    ]
    version = subprocess.check_output(["bun", "--version"], text=True).strip()
    if version != pinned:
        raise SystemExit(
            f"Expected Bun {pinned}, found {version}. Run this script with mise exec."
        )

    with TemporaryDirectory(prefix="knotkit-sketch-") as temp:
        raw_path = Path(temp) / "bun.json"
        subprocess.run(
            ["bun", "run", "evaluate:bun", "--output", str(raw_path)],
            cwd=ROOT / "packages",
            check=True,
        )
        result = project(json.loads(raw_path.read_text(encoding="utf-8")))

    save_and_render(result, args.output)


if __name__ == "__main__":
    main()

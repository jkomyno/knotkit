"""Measure four caller workloads against handwritten JavaScript baselines."""

from __future__ import annotations

import argparse
import json
import math
import os
import platform
import re
import shutil
import subprocess
from datetime import UTC, datetime
from hashlib import sha256
from pathlib import Path
from statistics import median
from tempfile import TemporaryDirectory, gettempdir
from time import monotonic

from collect import REPEATS, capture
from report import ROOT, save_and_render

PANELS = {
    "road-network": "baseline-first",
    "sliding-window-minimum": "baseline-last",
    "sliding-window-median": "baseline-first",
    "mst": "baseline-last",
}
PHASES = ("build", "query")
DIRECTIONS = {"knotkit-slower", "knotkit-faster"}
PROTOCOL = "packages/scalar-sketch/evaluation/protocol.ts"
SOURCE_LOADER = "scripts/benchmarks/native-source.mjs"
SUPERSEDED = ROOT / "evidence/evaluations/interface-tax/0.1.0/c650c8ca4030"
BUILD_CONSTANT = "EVALUATION_MINHASH_CONSTRUCTION_INVOCATIONS_PER_SAMPLE"
# Each audit describes the algorithm at the timed boundary.
ALGORITHM_AUDIT = {
    "road-build": {
        "panel": "road-network",
        "scope": "build",
        "baselineAlgorithm": "Pack outgoing rows in input order",
        "knotkitAlgorithm": "Normalize edges and construct canonical adjacency",
        "sameAlgorithm": False,
        "evidence": "The graph factories call normalizeEdges before building canonical rows; baselineGraph preserves input order in outgoing rows.",
    },
    "road-query": {
        "panel": "road-network",
        "scope": "query",
        "baselineAlgorithm": "Dijkstra with an indexed binary min-heap",
        "knotkitAlgorithm": "Dijkstra with an indexed binary min-heap",
        "sameAlgorithm": True,
        "evidence": "Both search loops settle the minimum unsettled vertex and decrease the queued key on a shorter route.",
    },
    "minimum-ring": {
        "panel": "sliding-window-minimum",
        "scope": "build and query",
        "baselineAlgorithm": "Monotonic candidate deque over an Int32Array ring",
        "knotkitAlgorithm": "Monotonic candidate deque over knotkit/deque",
        "sameAlgorithm": True,
        "evidence": "Both expire the head, discard strictly larger tail candidates, and emit the leftmost minimum when its position changes.",
    },
    "minimum-rescan": {
        "panel": "sliding-window-minimum",
        "scope": "build and query against rescan",
        "baselineAlgorithm": "Rescan on minimum expiry",
        "knotkitAlgorithm": "Monotonic candidate deque over knotkit/deque",
        "sameAlgorithm": False,
        "evidence": "rescanMinima documents O(n × width) worst-case comparisons; monotonicDequeMinima documents O(n).",
    },
    "median-ordered": {
        "panel": "sliding-window-median",
        "scope": "ordered-map build and query",
        "baselineAlgorithm": "Maintain a sorted window and select the lower rank",
        "knotkitAlgorithm": "Maintain a sorted window and select the lower rank",
        "sameAlgorithm": True,
        "evidence": "sortedArrayMedians performs bound and splice per slide; orderedMapMedians uses delete, set and at over the active positions.",
    },
    "median-frequency": {
        "panel": "sliding-window-median",
        "scope": "frequency-table build and query",
        "baselineAlgorithm": "Maintain a sorted window and select the lower rank",
        "knotkitAlgorithm": "Maintain key counts and select by cumulative frequency",
        "sameAlgorithm": False,
        "evidence": "frequencyMedians adds and subtracts counts and selects across them; sortedArrayMedians maintains individual sorted entries.",
    },
    "mst-prim": {
        "panel": "mst",
        "scope": "Prim build and query",
        "baselineAlgorithm": "Floyd heapify and eager Prim with indexed decrease-key",
        "knotkitAlgorithm": "Floyd heapify and eager Prim with indexed decrease-key",
        "sameAlgorithm": True,
        "evidence": "Both run prim with identical seed entries, comparator and updateKey calls; the queue arity varies by preset.",
    },
    "mst-kruskal": {
        "panel": "mst",
        "scope": "Kruskal build and query",
        "baselineAlgorithm": "Sorted-edge Kruskal with balanced path-compressed union-find",
        "knotkitAlgorithm": "Sorted-edge Kruskal with balanced path-compressed union-find",
        "sameAlgorithm": True,
        "evidence": "Both call kruskal with the same sort and unite loop; the hand-written set balances by size and the presets by rank.",
    },
}

BASELINES = {
    "road-network": ("Packed rows and Dijkstra", "baseline-dijkstra.ts", None, None),
    "sliding-window-minimum": (
        "Monotonic Int32Array ring",
        "monotonic-ring-minima.ts",
        None,
        None,
    ),
    "rescan": (
        "Rescan on expiry",
        "sliding-window-minimum.ts",
        "export const rescanMinima",
        "/** Create a scan",
    ),
    "sliding-window-median": (
        "Maintained sorted array",
        "sliding-window-median.ts",
        "function ascending",
        "/** Create a scan",
    ),
    "prim": (
        "Binary decrease-key heap",
        "baseline-heap-union-find.ts",
        "export const baselineHeap",
        "/** Dense union-find",
    ),
    "kruskal": ("Dense union-find", "baseline-heap-union-find.ts", "/** Dense union-find", None),
}


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def excerpt(panel, workload):
    baseline_key = workload if workload in BASELINES else panel
    label, name, start, end = BASELINES[baseline_key]
    source = f"problems/{panel}/src/{name}"
    lines = (ROOT / source).read_text(encoding="utf-8").splitlines()
    first = next(i for i, line in enumerate(lines) if line.startswith(start)) if start else 0
    last = next(i for i, line in enumerate(lines) if line.startswith(end)) if end else len(lines)
    while not lines[last - 1]:
        last -= 1
    return {"label": label, "sourceFile": source, "lineSpan": [first + 1, last]}, "\n".join(
        lines[first:last]
    )


def protocol():
    literals = (ROOT / PROTOCOL).read_text(encoding="utf-8")

    def floor(name):
        return float(
            re.search(
                rf"^export const EVALUATION_{name}_FLOOR = ([0-9.]+) as const$",
                literals,
                re.MULTILINE,
            )[1]
        )

    build_invocations = int(
        re.search(rf"^export const {BUILD_CONSTANT} = (\d+) as const$", literals, re.MULTILINE)[1]
    )
    return {
        "source": PROTOCOL,
        "buildBatchSource": BUILD_CONSTANT,
        "buildInvocationsPerSample": build_invocations,
        "queryInvocationsPerSample": 1,
        "frontierInvocationsPerSample": 1,
        "rawEncoding": "sorted keys, compact UTF-8 JSON, trailing LF",
        "p50Repeats": REPEATS,
        "moduleLoading": "Native ESM with @knotkit/source exports, transpiled on load",
        "materialityFloor": floor("MATERIALITY"),
        "repeatabilityFloor": floor("REPEATABILITY"),
        "materiality": "(larger median - smaller median) / larger median",
        "spread": "(maximum p50 - minimum p50) / median p50",
        "rerunRatioChange": "absolute change / first-run ratio",
        "publishedVerdict": "same algorithm and same directional verdict in both captures within the repeatability bound",
    }


def environment(version, revision):
    node = json.loads(
        subprocess.check_output(
            [
                "node",
                "-p",
                (
                    "JSON.stringify({version: process.versions.node, v8: process.versions.v8, "
                    "cpu: require('node:os').cpus()[0]?.model})"
                ),
            ],
            text=True,
        )
    )
    inputs = [
        "package.json",
        "bun.lock",
        ".mise.toml",
        "vitest.config.base.ts",
        PROTOCOL,
        "scripts/benchmarks",
        *(f"problems/{panel}" for panel in PANELS),
        *(
            f"packages/{module}"
            for module in (
                "deque",
                "disjoint-set",
                "errors",
                "frequency-table",
                "graph",
                "heap",
                "ordered-map",
                "prng",
                "testing",
            )
        ),
        "packages/package.json",
    ]
    tracked = git("ls-files", "--", *inputs).splitlines()
    added = [
        str(Path(__file__).resolve().relative_to(ROOT)),
        SOURCE_LOADER,
        "packages/heap/src/dense-integer-priority-queue.ts",
        "problems/road-network/src/frontier-dijkstra.ts",
        "scripts/benchmarks/tax-build.mjs",
        "scripts/benchmarks/tax-build.d.mts",
        "problems/sliding-window-minimum/src/monotonic-ring-minima.ts",
        "problems/mst/src/baseline-heap-union-find.ts",
    ]
    harness = sha256()
    for path in sorted(set(tracked + added)):
        harness.update(f"{path}\0{digest(ROOT / path)}\n".encode())
    return {
        "runtime": "Node.js",
        "runtimeVersion": node["version"],
        "engine": f"V8 {node['v8']}",
        "os": f"{platform.system()} {platform.release()}",
        "machine": f"{node.get('cpu', platform.machine())} · {platform.machine()}",
        "logicalCores": os.cpu_count(),
        "revision": revision,
        "workingTree": "dirty" if git("status", "--porcelain") else "clean",
        "date": datetime.now(UTC).isoformat(timespec="seconds"),
        "harnessSha256": harness.hexdigest(),
        "packageVersion": version,
    }


def module_for(panel, workload, kind):
    if panel == "road-network":
        return "graph"
    if panel == "sliding-window-minimum":
        return "deque"
    if panel == "sliding-window-median":
        return "ordered-map" if kind == "indexed-skip-list" else "frequency-table"
    return "heap" if workload == "prim" else "disjoint-set"


def probe(module, metadata):
    # Identify the actual record by its predicate so a reorder cannot change the probe.
    prefix, justification = {
        "graph": (
            "an ordered frontier",
            "The caller uses Dijkstra's built-in frontier and supplies no heuristic.",
        ),
        "deque": (
            "a bounded forward-only scan",
            "New minima can pop candidates from the back, moving the tail backwards.",
        ),
        "ordered-map": (
            "rank and selection over bounded unsigned integer IDs",
            "Positions have value payloads and are ranked by value, then by position.",
        ),
        "frequency-table": (
            "rank keys under a custom comparator",
            "The scan ranks bounded keys in numeric order and stores counts only.",
        ),
        "heap": (
            "sort a fixed array once",
            "Prim needs the minimum of changing resident priorities and decrease-key.",
        ),
        "disjoint-set": (
            "sort edges by weight",
            "Kruskal sorts separately, then uses the set for component merges.",
        ),
    }[module]
    inside = module == "deque" and metadata["forwardOnly"]
    if inside:
        justification = "The known nondecreasing input only appends or expires positions, so both cursors can move forward."
    source = f"packages/{module}/knotkit.capability.json"
    (entry,) = [
        entry for entry in read_json(ROOT / source)["notFor"] if entry["need"].startswith(prefix)
    ]
    return {"sourceFile": source, **entry, "inside": inside, "reason": justification}


def comparisons(raw, expected_order, rules):
    if not raw["success"] or len(raw["testResults"]) != 1:
        raise ValueError("Expected one passing benchmark file per panel")
    groups = {}
    for test in raw["testResults"][0]["assertionResults"]:
        if not test["title"].startswith("interface tax / "):
            continue
        if test["status"] != "passed" or len(test["benchmarks"]) != REPEATS:
            raise ValueError(f"Missing passing repeats for {test['title']}")
        metadata = test["meta"]["interfaceTax"]
        if metadata["order"] != expected_order:
            raise ValueError(f"Unexpected registration order for {test['title']}")
        if metadata["options"]["time"] or metadata["options"]["warmupTime"]:
            raise ValueError(f"Expected fixed-count timers for {test['title']}")
        expected_invocations = rules[f"{metadata['phase']}InvocationsPerSample"]
        if metadata["invocationsPerSample"] != expected_invocations:
            raise ValueError(f"Unexpected batch size for {test['title']}")
        key = tuple(metadata.get(field) for field in ("fixture", "width", "workload", "phase"))
        runs = [
            {task["name"]: task["latency"] for task in group["tasks"]}
            for group in test["benchmarks"]
        ]
        labels = set(runs[0])
        if len(labels) < 2 or "baseline" not in labels or any(run.keys() != labels for run in runs):
            raise ValueError(f"Missing comparison rows for {test['title']}")
        if key in groups:
            raise ValueError(f"Duplicate comparison {key}")
        groups[key] = (metadata, {label: [run[label] for run in runs] for label in runs[0]})
    if not groups:
        raise ValueError("No interface tax comparisons captured")
    return groups


def measure(label, baseline_label, group, not_for, audit, rules):
    metadata, rows = group
    samples = [
        {"knotkitMs": actual["p50"], "baselineMs": base["p50"]}
        for actual, base in zip(rows[label], rows[baseline_label])
    ]
    invocations = metadata["invocationsPerSample"]
    knotkit = [sample["knotkitMs"] / invocations for sample in samples]
    baseline = [sample["baselineMs"] / invocations for sample in samples]
    if any(not math.isfinite(value) or value <= 0 for value in knotkit + baseline):
        raise ValueError(f"Invalid p50 for {metadata['fixture']} / {label}")
    kmedian, bmedian = median(knotkit), median(baseline)
    krange, brange = [min(knotkit), max(knotkit)], [min(baseline), max(baseline)]
    kspread, bspread = (krange[1] - krange[0]) / kmedian, (brange[1] - brange[0]) / bmedian
    verdict = "indistinguishable"
    if not_for["inside"]:
        verdict, reason = "invalid", f"Rule 7 applies. {not_for['reason']}"
    elif any(
        task["samplesCount"] != metadata["options"]["iterations"]
        for row in (label, baseline_label)
        for task in rows[row]
    ):
        verdict, reason = (
            "invalid",
            "Rule 5 requires the shared measured iteration count.",
        )
    elif not audit["sameAlgorithm"]:
        verdict, reason = "algorithm-choice", audit["evidence"]
    elif max(kspread, bspread) > rules["repeatabilityFloor"]:
        reason = "At least one p50 spread exceeds the repeatability bound."
    elif not (krange[0] > brange[1] or brange[0] > krange[1]):
        reason = "The retained p50 ranges overlap."
    elif 1 - min(kmedian, bmedian) / max(kmedian, bmedian) < rules["materialityFloor"]:
        reason = "The median separation is below the materiality floor."
    else:
        verdict = "knotkit-slower" if kmedian > bmedian else "knotkit-faster"
        reason = "Disjoint p50 ranges with repeatable, material median separation."
    return {
        "knotkitMedianMs": kmedian,
        "baselineMedianMs": bmedian,
        "samples": samples,
        "knotkitRangeMs": krange,
        "baselineRangeMs": brange,
        "ratio": kmedian / bmedian,
        "verdict": verdict,
        "reason": reason,
    }


def audit_keys(panel, workload, module, baseline_label):
    if panel == "road-network":
        return {"build": "road-build", "query": "road-query"}
    if panel == "sliding-window-minimum":
        audit = "minimum-rescan" if baseline_label == "rescan" else "minimum-ring"
    elif panel == "sliding-window-median":
        audit = "median-ordered" if module == "ordered-map" else "median-frequency"
    else:
        audit = f"mst-{workload}"
    return dict.fromkeys(PHASES, audit)


def panel_cells(panel, raw, rules):
    groups = comparisons(raw, PANELS[panel], rules)
    cells, quotes, builds_used = [], {}, set()
    for (fixture, width, workload, phase), query in groups.items():
        if phase != "query":
            continue
        build_key = (fixture, width, "graph" if panel == "road-network" else workload, "build")
        build = groups[build_key]
        builds_used.add(build_key)
        metadata, rows = query
        if rows.keys() != build[1].keys() or metadata["options"] != build[0]["options"]:
            raise ValueError(f"Build/query registrations differ for {fixture} / {workload}")
        variants = {row["preset"]: row for row in build[0].get("rows", [])}
        baseline_labels = (
            ("baseline", "rescan") if panel == "sliding-window-minimum" else ("baseline",)
        )
        if not set(baseline_labels) <= rows.keys():
            raise ValueError(f"Missing baseline for {fixture} / {workload}")
        for baseline_label in baseline_labels:
            baseline, source = excerpt(
                panel, workload if baseline_label == "baseline" else baseline_label
            )
            quotes[baseline["label"]] = (baseline, source)
            for label in sorted(rows.keys() - set(baseline_labels)):
                variant = variants.get(label, {"kind": label})
                module = module_for(panel, workload, variant["kind"])
                not_for = probe(module, metadata)
                audits = audit_keys(panel, workload, module, baseline_label)
                stages = {
                    phase: measure(
                        label, baseline_label, group, not_for, ALGORITHM_AUDIT[audits[phase]], rules
                    )
                    for phase, group in (("build", build), ("query", query))
                }
                counts = {
                    field: metadata[field]
                    for field in (
                        "vertices",
                        "edges",
                        "values",
                        "width",
                        "keyCount",
                        "queries",
                        "seed",
                        "source",
                        "target",
                    )
                    if field in metadata
                }
                counts["buildItems"] = (
                    width
                    if width is not None
                    else counts["edges"]
                    if panel == "road-network"
                    else counts["vertices"]
                )
                if panel == "road-network":
                    counts["pairs"] = int(workload == "to-target")
                cells.append(
                    {
                        "panel": panel,
                        "problem": f"problems/{panel}",
                        "workload": workload,
                        "fixture": fixture,
                        "knotkit": {"subpath": f"knotkit/{module}", **variant},
                        "baseline": baseline,
                        "algorithmAudit": audits,
                        "invocationsPerSample": {
                            "build": build[0]["invocationsPerSample"],
                            "query": metadata["invocationsPerSample"],
                        },
                        "inputSize": counts.get("values", counts.get("vertices")),
                        "counts": counts,
                        "runs": [{"number": 1, **stages}],
                        "checksumEqual": True,
                        "notForProbe": not_for,
                        "iterations": metadata["options"]["iterations"],
                        "warmupIterations": metadata["options"]["warmupIterations"],
                        "order": metadata["order"],
                    }
                )
    if not cells or builds_used != {key for key in groups if key[-1] == "build"}:
        raise ValueError(f"{panel} has an unpaired build or no cells")
    return cells, quotes


def cell_key(cell, *, include_baseline=True):
    return (
        cell["panel"],
        cell["fixture"],
        cell["counts"].get("width"),
        cell["workload"],
        cell["knotkit"].get("preset", cell["knotkit"]["kind"]),
        *((cell["baseline"]["label"],) if include_baseline else ()),
    )


def label(cell):
    return cell["knotkit"].get("preset", cell["knotkit"]["kind"])


def comparison_charts(cells, audits):
    groups = {}
    for cell in cells:
        for phase in PHASES:
            if not audits[cell["algorithmAudit"][phase]]["sameAlgorithm"]:
                continue
            key = (
                cell["panel"],
                cell["fixture"],
                cell["counts"].get("width"),
                cell["workload"],
                phase,
            )
            groups.setdefault(key, {})[label(cell)] = cell
    charts = {panel: [] for panel in PANELS}
    for (panel, fixture, width, workload, phase), cells_by_label in groups.items():
        first = next(iter(cells_by_label.values()))
        rows = [
            {
                "label": name
                + (
                    f" ({cell[phase]['verdict']})"
                    if phase in cell and cell[phase]["verdict"] in {"invalid", "unstable"}
                    else ""
                ),
                "baseline": False,
                "medianMs": cell["runs"][-1][phase]["knotkitMedianMs"],
                "rangeMs": cell["runs"][-1][phase]["knotkitRangeMs"],
            }
            for name, cell in cells_by_label.items()
        ]
        rows.append(
            {
                "label": first["baseline"]["label"],
                "baseline": True,
                "medianMs": first["runs"][-1][phase]["baselineMedianMs"],
                "rangeMs": first["runs"][-1][phase]["baselineRangeMs"],
            }
        )
        counts = first["counts"]
        detail = (
            f"{fixture}, {counts['values']:,} items, width {width}"
            if width
            else f"{fixture}, {counts['vertices']:,} vertices, {counts['edges']:,} edges"
        )
        detail += f", {counts['buildItems' if phase == 'build' else 'queries']:,} {'build items' if phase == 'build' else 'queries'}"
        charts[panel].append({"title": f"{workload} {phase}", "detail": detail, "rows": rows})
    return [
        {"id": panel, "title": panel.replace("-", " ").capitalize(), "workloads": workloads}
        for panel, workloads in charts.items()
        if workloads
    ]


def published_stage(first, second, bound):
    delta = abs(second["ratio"] / first["ratio"] - 1)
    first_verdict, second_verdict = first["verdict"], second["verdict"]
    if first_verdict == second_verdict == "invalid" and first["reason"] == second["reason"]:
        verdict, reason = "invalid", first["reason"]
    elif "invalid" in (first_verdict, second_verdict):
        verdict = "invalid"
        reason = " ".join(
            f"Run {number} was invalid. {stage['reason']}"
            for number, stage in enumerate((first, second), start=1)
            if stage["verdict"] == "invalid"
        )
    elif first_verdict != second_verdict or delta > bound:
        verdict = "unstable"
        reason = f"Run 1 was {first_verdict}. Run 2 was {second_verdict}."
        if delta > bound:
            reason += f" Run 2's ratio moved {delta:.1%} from run 1, beyond the {bound:.0%} bound."
    elif first_verdict in DIRECTIONS:
        verdict, reason = (
            first_verdict,
            "Both runs supported this direction within the ratio bound.",
        )
    else:
        verdict, reason = (
            "indistinguishable",
            "Both runs were indistinguishable within the ratio bound.",
        )
    return {"verdict": verdict, "reason": reason, "relativeRatioChange": delta}


def compare_runs(previous, cells, run, rules):
    if previous is None:
        return cells, None
    for key in (
        "runtime",
        "runtimeVersion",
        "engine",
        "os",
        "machine",
        "logicalCores",
        "revision",
        "harnessSha256",
    ):
        if previous["run"][key] != run[key]:
            raise ValueError(f"Rerun differs on {key}")
    if previous.get("consistency") is not None:
        raise ValueError("--compare-with requires a single capture")
    reference = {cell_key(cell): cell for cell in previous["cells"]}
    if len(cells) != len(reference) or reference.keys() != {cell_key(cell) for cell in cells}:
        raise ValueError("The rerun has a different set of cells")

    published, changed, outside = [], [], []
    unstable = dict.fromkeys(PHASES, 0)
    worst = 0.0
    bound = rules["repeatabilityFloor"]
    for cell in cells:
        key = cell_key(cell)
        other = reference[key]
        first_meta = {field: value for field, value in other.items() if field != "runs"}
        second_meta = {field: value for field, value in cell.items() if field != "runs"}
        if first_meta != second_meta:
            raise ValueError(f"The rerun has different benchmark metadata for {key}")
        (first,) = other["runs"]
        (second,) = cell["runs"]
        stages = {}
        for phase in PHASES:
            stage = published_stage(first[phase], second[phase], bound)
            audit = ALGORITHM_AUDIT[cell["algorithmAudit"][phase]]
            stage["sameAlgorithm"] = audit["sameAlgorithm"]
            if not stage["sameAlgorithm"]:
                stage.update(verdict="algorithm-choice", reason=audit["evidence"])
            stages[phase] = stage
            if stage["verdict"] == "unstable":
                unstable[phase] += 1
            delta = stage["relativeRatioChange"]
            worst = max(worst, delta)
            if first[phase]["verdict"] != second[phase]["verdict"]:
                changed.append(
                    {
                        "cell": key,
                        "phase": phase,
                        "first": first[phase]["verdict"],
                        "second": second[phase]["verdict"],
                    }
                )
            if delta > bound:
                outside.append({"cell": key, "phase": phase, "relativeChange": delta})
        published.append(
            {
                **second_meta,
                "runs": [first, {**second, "number": 2}],
                **stages,
                "verdict": stages["query"]["verdict"],
                "reason": stages["query"]["reason"],
            }
        )
    return published, {
        "passed": not any(unstable.values()),
        "unstableByPhase": unstable,
        "phaseComparisons": len(PHASES) * len(cells),
        "maxRelativeRatioChange": worst,
        "changedVerdicts": changed,
        "ratiosOutsideBound": outside,
    }


FRONTIER_PAIRS = {
    "generic / handwritten": ("generic-checked", "baseline"),
    "dense / handwritten": ("dense-checked", "baseline"),
    "dense / generic": ("dense-checked", "generic-checked"),
    "checked / trusted dense": ("dense-checked", "dense-trusted"),
}
FRONTIER_TARGET_RATIO = 1.5


def frontier_controls(raw, rules):
    controls = []
    for (fixture, _, workload, phase), group in comparisons(
        raw, PANELS["road-network"], rules
    ).items():
        if phase != "frontier":
            continue
        metadata, rows = group
        expected = {name for pair in FRONTIER_PAIRS.values() for name in pair}
        if rows.keys() != expected:
            raise ValueError(f"Unexpected frontier control rows for {fixture}")
        comparisons_by_pair = {
            pair: measure(
                actual, baseline, group, {"inside": False}, {"sameAlgorithm": True}, rules
            )
            for pair, (actual, baseline) in FRONTIER_PAIRS.items()
        }
        controls.append(
            {
                "fixture": fixture,
                "workload": workload,
                "vertices": metadata["vertices"],
                "edges": metadata["edges"],
                "source": metadata["source"],
                "target": metadata.get("target"),
                "checksumEqual": True,
                "iterations": metadata["options"]["iterations"],
                "warmupIterations": metadata["options"]["warmupIterations"],
                "runs": [comparisons_by_pair],
            }
        )
    if len(controls) != 4:
        raise ValueError("Expected one frontier control per road fixture and search")
    return controls


def compare_frontiers(previous, controls, rules):
    if previous is None:
        return controls
    reference = {(c["fixture"], c["workload"]): c for c in previous["roadFrontier"]}
    if len(reference) != len(controls):
        raise ValueError("Frontier control count changed between captures")
    for control in controls:
        first = reference[(control["fixture"], control["workload"])]
        if {key: value for key, value in first.items() if key != "runs"} != {
            key: value for key, value in control.items() if key != "runs"
        }:
            raise ValueError("Frontier control changed between captures")
        control["runs"].insert(0, first["runs"][0])
        control["verdicts"] = {
            pair: published_stage(first_run, control["runs"][1][pair], rules["repeatabilityFloor"])
            for pair, first_run in first["runs"][0].items()
        }
    return controls


def ratio_range(ratios):
    return [min(ratios), max(ratios)]


def frontier_findings(controls):
    def ranges(pair):
        by_run = [
            [run[pair]["ratio"] for run in runs]
            for runs in zip(*(c["runs"] for c in controls), strict=True)
        ]
        return {
            "range": ratio_range([ratio for ratios in by_run for ratio in ratios]),
            "byRun": [ratio_range(ratios) for ratios in by_run],
        }

    dense_to_handwritten = ranges("dense / handwritten")
    dense_to_generic = ranges("dense / generic")
    by_fixture = {}
    for control in controls:
        by_fixture.setdefault(control["fixture"], []).extend(
            run["dense / handwritten"]["ratio"] for run in control["runs"]
        )
    outcome = "met" if dense_to_handwritten["range"][1] < FRONTIER_TARGET_RATIO else "missed"
    generic_min, generic_max = dense_to_generic["range"]
    handwritten_min, handwritten_max = dense_to_handwritten["range"]
    target = {
        "preregistered": f"knotkit / baseline < {FRONTIER_TARGET_RATIO}",
        "phase": "query",
        "workload": "matched packed-road replay",
        "threshold": FRONTIER_TARGET_RATIO,
        "measuredRange": dense_to_handwritten["range"],
        "measuredByFixture": {fixture: ratio_range(ratios) for fixture, ratios in by_fixture.items()},
        "outcome": outcome,
        "residual": {
            "denseToGeneric": dense_to_generic,
            "denseToHandwritten": dense_to_handwritten,
            "summary": (
                f"The dense frontier took {generic_min:.2f}–{generic_max:.2f}× the generic frontier's "
                f"time and {handwritten_min:.2f}–{handwritten_max:.2f}× the handwritten baseline's time."
            ),
        },
    }
    checked_pair = "checked / trusted dense"
    checked_to_trusted = ranges(checked_pair)
    checked_min, checked_max = checked_to_trusted["range"]
    decisions = {
        "assertCost": {
            "decision": "retain",
            "checkedToTrusted": checked_to_trusted,
            "verdictsByFixtureAndSearch": {
                f"{c['fixture']} / {c['workload']}": c["verdicts"][checked_pair]["verdict"]
                for c in controls
            },
            "evidence": (
                f"Checked/trusted measured {checked_min:.2f}–{checked_max:.2f}× on the nonnegative road fixtures. "
                "Graph construction accepts finite negative weights, and Dijkstra validates custom costs."
            ),
        },
        "shippedDijkstraFrontier": {
            "decision": "retain generic",
            "evidence": (
                "Road-network injects graph layouts into the shipped Dijkstra. "
                "The matched packed-road replay injects queue factories into a separate search loop."
            ),
        },
    }
    return target, decisions


def regression_check(cells, rules):
    old = {cell_key(cell): cell for cell in read_json(SUPERSEDED / "cells.json")["cells"]}
    matched = 0
    regressions = []
    for cell in cells:
        prior = old.get(cell_key(cell))
        if not prior:
            continue
        for phase in PHASES:
            if (
                not cell[phase]["sameAlgorithm"]
                or cell[phase]["verdict"] == "invalid"
                or prior[phase]["verdict"] == "invalid"
            ):
                continue
            matched += 1
            before = [run[phase]["ratio"] for run in prior["runs"]]
            after = [run[phase]["ratio"] for run in cell["runs"]]
            # Require both new ratios to exceed both old ratios by the bound.
            # This is stricter than comparing one selected pair of runs.
            if (
                min(after) / max(before) - 1 > rules["repeatabilityFloor"]
                and 1 - max(before) / min(after) >= rules["materialityFloor"]
            ):
                regressions.append(
                    {"cell": cell_key(cell), "phase": phase, "before": before, "after": after}
                )
    return {"matchedPhases": matched, "regressions": regressions}


VERDICT_LABELS = {
    "knotkit-slower": "slower",
    "knotkit-faster": "faster",
    "indistinguishable": "indist.",
    "invalid": "invalid",
    "unstable": "unstable",
    "algorithm-choice": "algorithm-choice",
}


def display_stage(stage):
    def span(values):
        return f"{values[0]:.3g}–{values[1]:.3g}"

    return (
        f"{stage['ratio']:.3g}× · {VERDICT_LABELS[stage['verdict']]}<br>"
        f"{span(stage['knotkitRangeMs'])} / {span(stage['baselineRangeMs'])}"
    )


def build_stability(cells):
    panels = {cell["panel"] for cell in cells}
    prior = [
        cell for cell in read_json(SUPERSEDED / "cells.json")["cells"] if cell["panel"] in panels
    ]
    batched = [c for c in cells if ALGORITHM_AUDIT[c["algorithmAudit"]["build"]]["sameAlgorithm"]]
    previously_measured = {cell_key(c) for c in batched}
    matched_prior = [c for c in prior if cell_key(c) in previously_measured]
    matched_keys = {cell_key(c) for c in matched_prior}
    return {
        "pilotCells": len(prior),
        "pilotDirectional": sum(c["build"]["verdict"] in DIRECTIONS for c in prior),
        "batchedTaxCells": len(batched),
        "batchedTaxDirectional": sum(c["build"]["verdict"] in DIRECTIONS for c in batched),
        "matchedCells": len(matched_prior),
        "matchedPilotDirectional": sum(c["build"]["verdict"] in DIRECTIONS for c in matched_prior),
        "matchedBatchedDirectional": sum(
            c["build"]["verdict"] in DIRECTIONS for c in batched if cell_key(c) in matched_keys
        ),
    }


def markdown(
    cells,
    quotes,
    run,
    times,
    output,
    previous,
    consistency,
    stability,
    rules,
    controls,
    regressions,
    frontier_target,
):
    lines = [
        "# Knotkit interface tax",
        "",
        (
            f"Measured on {run['runtime']} {run['runtimeVersion']} ({run['engine']}), {run['machine']}, "
            f"{run['logicalCores']} logical cores. Source revision `{run['revision']}`, {run['workingTree']} working tree."
        ),
        "",
    ]
    if consistency is None:
        lines.append(
            "This first capture records provisional measurements for a second independent run."
        )
    else:
        build = consistency["unstableByPhase"]["build"]
        query = consistency["unstableByPhase"]["query"]
        build_result = (
            f"Build tax evidence at these sizes failed to reproduce in {build} cells"
            if build
            else "Build evidence had no unstable cells"
        )
        query_result = (
            f"query tax evidence held except in {query} cells"
            if query
            else "query evidence had no unstable cells"
        )
        lines.append(
            f"{build_result}, and {query_result}. "
            "The report marks those cells unstable and publishes directional claims only when both runs agree within the ratio bound."
        )
    lines += [
        "",
        (
            "Ratios divide Knotkit's median by the baseline median. Measurements show the Knotkit and baseline min–max "
            "p50 ranges in milliseconds per invocation. "
            "Each cell retains both run summaries in `runs` after pairing. Raw p50 batches are stored locally with SHA-256 digests. "
            "The top-level cell verdict mirrors the combined query verdict. [Cell data](./cells.json)"
        ),
        "",
    ]
    lines += [
        "",
        "## Dense integer frontier",
        "",
        (
            "`dense-integer-priority-queue-min` names the domain that indexes the position table. "
            "`dense-indexed-priority-queue-min` repeats the indexing property shared by all priority queues, "
            "and `typed-array-priority-queue-min` describes storage without identifying the value domain."
        ),
        (
            "`denseIntegerMinPriorityQueue(capacity, keyOrder, entries?)` accepts capacities from 0 through "
            "2³¹ − 1. Out-of-domain pushes throw `INVALID_VALUE`. Pushing a resident value throws "
            "`DUPLICATE_VALUE`. Binary and JSON retain capacity and exact heap order, with a one-million-slot "
            "wire capacity budget."
        ),
    ]
    if frontier_target:
        low, high = frontier_target["measuredRange"]
        lines += [
            "",
            (
                f"The matched packed-road replay {frontier_target['outcome']} its preregistered query target of "
                f"`{frontier_target['preregistered']}`, measuring {low:.2f}–{high:.2f}× the handwritten baseline."
            ),
            "",
            (
                "Adopting the dense frontier in `knotkit/graph` requires a guarantee of dense integer vertex IDs, "
                "a contract change outside this pass."
            ),
        ]
    if controls:
        lines += [
            "",
            "## Road frontier control",
            "",
            (
                "Every row uses the same packed rows and seeded queries. The generic and dense checked arms share "
                "one loop and differ only in the injected queue. The trusted arm omits the cost predicate on the "
                "already-validated nonnegative road fixtures. The shipped graph Dijkstra rows still use the default "
                "frontier and include the graph reader and public API work."
            ),
            "",
            "| Fixture | Search | Comparison | Run 1 ratio and p50 ranges (ms) | Run 2 ratio and p50 ranges (ms) | Published verdict |",
            "| --- | --- | --- | --- | --- | --- |",
        ]
        for control in controls:
            for pair in FRONTIER_PAIRS:
                one = display_stage(control["runs"][0][pair])
                two = display_stage(control["runs"][1][pair]) if previous else "—"
                result = control["verdicts"][pair]["verdict"] if previous else "—"
                lines.append(
                    f"| {control['fixture']} | {control['workload']} | {pair} | {one} | {two} | {result} |"
                )
        if previous:
            lines += [
                "",
                (
                    "Graph construction accepts finite negative edge weights. Removing the generic cost check "
                    "would change how Dijkstra rejects such edges. A custom cost callback also needs validation."
                ),
            ]
    if regressions:
        lines += [
            "",
            "## Comparison with the superseded pilot",
            "",
            (
                f"{len(regressions['regressions'])} of {regressions['matchedPhases']} matched tax phases showed "
                "a ratio increase past both floors in both fresh captures relative to both previous captures."
            ),
        ]
        for row in regressions["regressions"]:
            panel, fixture, width, workload, layout, baseline = row["cell"]
            detail = f", width {width}" if width is not None else ""
            before = sorted(row["before"])
            after = sorted(row["after"])
            lines.append(
                f"- {panel}, {fixture}{detail}, {workload}, {layout} vs {baseline}, {row['phase']} "
                f"moved from {before[0]:.3g}–{before[-1]:.3g}× to {after[0]:.3g}–{after[-1]:.3g}×."
            )

    lines += [
        "",
        "## Algorithm audit",
        "",
        "| Panel | Scope | Baseline algorithm | Knotkit algorithm | Same algorithm | Evidence |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for audit in ALGORITHM_AUDIT.values():
        if audit["panel"] in times:
            lines.append(
                f"| {audit['panel']} | {audit['scope']} | {audit['baselineAlgorithm']} | "
                f"{audit['knotkitAlgorithm']} | {'yes' if audit['sameAlgorithm'] else 'no'} | {audit['evidence']} |"
            )
    if stability:
        prior_report = os.path.relpath(SUPERSEDED / "report.md", output.resolve())
        lines += [
            "",
            "## Build-phase stability",
            "",
            "| Scope | Stable directional builds | Total build cells |",
            "| --- | ---: | ---: |",
            f"| Superseded pilot | {stability['pilotDirectional']} | {stability['pilotCells']} |",
            f"| Batched builds admitted by the algorithm audit | {stability['batchedTaxDirectional']} | {stability['batchedTaxCells']} |",
            f"| Overlapping comparisons, prior | {stability['matchedPilotDirectional']} | {stability['matchedCells']} |",
            f"| Overlapping comparisons, batched | {stability['matchedBatchedDirectional']} | {stability['matchedCells']} |",
            "",
            (
                f"Both pilots batch the build phase. This run adds a dense Prim row and the road frontier controls. "
                f"[Superseded pilot]({prior_report})"
            ),
        ]
    for same_algorithm, section in ((True, "Interface tax"), (False, "Algorithm choice")):
        lines += ["", f"## {section}", ""]
        if not same_algorithm:
            lines += [
                "These pairs compare different algorithms or build work. Their timings describe that choice.",
                "",
            ]
        for phase in PHASES:
            lines += ["", f"### {phase.capitalize()} verdicts", ""]
            for panel in times:
                panel_cells = [
                    cell
                    for cell in cells
                    if cell["panel"] == panel
                    and ALGORITHM_AUDIT[cell["algorithmAudit"][phase]]["sameAlgorithm"]
                    == same_algorithm
                ]
                if not panel_cells:
                    continue
                lines += ["", f"#### {panel}", ""]
                if (
                    consistency
                    and same_algorithm
                    and phase == "build"
                    and not any(cell[phase]["verdict"] in DIRECTIONS for cell in panel_cells)
                ):
                    unstable = sum(cell[phase]["verdict"] == "unstable" for cell in panel_cells)
                    indistinguishable = sum(
                        cell[phase]["verdict"] == "indistinguishable" for cell in panel_cells
                    )
                    invalid = sum(cell[phase]["verdict"] == "invalid" for cell in panel_cells)
                    lines += [
                        (
                            f"This panel produced no stable directional build verdict. {unstable} cells failed the "
                            f"cross-run rule, {indistinguishable} were indistinguishable in both runs, and {invalid} were invalid."
                        ),
                        "",
                    ]
                lines += [
                    "| Fixture | Workload | Knotkit | Baseline | Run 1 ratio and ranges (ms)"
                    + (
                        " | Run 2 ratio and ranges (ms) | Published verdict | Nearest `notFor` |"
                        if consistency
                        else " | Nearest `notFor` |"
                    ),
                    "| --- | --- | --- | --- | --- |"
                    + (" --- | --- | --- |" if consistency else " --- |"),
                ]
                for cell in panel_cells:
                    width = cell["counts"].get("width")
                    fixture = f"{cell['fixture']} (w={width})" if width else cell["fixture"]
                    p = cell["notForProbe"]
                    inside = "inside" if p["inside"] else "outside"
                    probe_text = f"{p['need']} ({inside})<br>Route to {p['use']}."
                    measurements = " | ".join(
                        display_stage(observation[phase]) for observation in cell["runs"]
                    )
                    row = f"| {fixture} | {cell['workload']} | {label(cell)} | {cell['baseline']['label']} | {measurements} |"
                    if consistency:
                        stage = cell[phase]
                        verdict = VERDICT_LABELS[stage["verdict"]]
                        if stage["verdict"] in {"unstable", "invalid"}:
                            verdict += f"<br>{stage['reason']}"
                        row += f" {verdict} |"
                    lines.append(f"{row} {probe_text} |")
    lines += [
        "",
        "## Boundaries and verdict rules",
        "",
        (
            "Node runs native ESM and resolves public Knotkit subpaths with the `@knotkit/source` condition. "
            "TypeScript transpilation runs at module load. This avoids the export getters added by the Vite "
            "module runner. [Vitest benchmark guidance](https://vitest.dev/guide/benchmarking#module-runner-overhead)"
        ),
        "",
        (
            "1. Every pair uses the same caller-side emit closure or comparator. Intrinsic library work such as "
            "graph normalization, reverse adjacency, or priority-queue tuple creation remains in its own timer."
        ),
        (
            "2. Road builds a graph from parsed columns, then runs one Dijkstra search per query sample. "
            "One-source checks all distances. To-target checks the target cost and verifies the recovered path endpoints before timing."
        ),
        (
            f"3. Each build sample times {rules['buildInvocationsPerSample']} independent builds. Window builds use "
            "the pre-sliced first full window, so median validates only that prefix in the build sample. "
            "Query scans start timing at the first emit and continue over the same state on the full input. "
            "Sort-each-window serves as a median oracle on the narrow widths. "
            "Rule 6 excludes it from scoring because it copies each window before sorting. Wide widths retain the existing exclusion."
        ),
        (
            "4. MST builds seed an eager heap or singleton sets from the shared parsed graph. Vitest prepares a fresh "
            "structure before each query sample. Both sides run the same Prim or Kruskal solver, including Kruskal's "
            "edge sort and tree orientation. The old naive Kruskal row stays outside the tax comparison and retains its vertex limit."
        ),
        (
            "5. Fixtures and query inputs are prepared once and shared. Build and query checksums or complete answers "
            "must match before timing. A failed assertion aborts the capture. All rows in each comparison have an equal "
            "fixed iteration and warmup budget, and measured counts are checked against that budget."
        ),
        (
            f"6. The scalar-sketch protocol supplies the {rules['materialityFloor']:.0%} materiality floor and "
            f"{rules['repeatabilityFloor']:.0%} repeatability bound. A directional result requires disjoint retained "
            "ranges, median separation above the floor, and a relative range width within the repeatability bound "
            "on each side within a run. The published verdict also requires agreement between the two runs "
            "and a ratio change within the bound. A disagreement or a larger change is unstable. A Rule 7 "
            "exclusion stays invalid."
        ),
        (
            "7. Each row checks the nearest capability `notFor` entry. A matching entry makes both phases invalid. "
            "Road-network and median register the baseline first. Minimum and MST register it last. Each panel runs "
            "in its own worker process."
        ),
        "",
        "## Wall time",
        "",
        "| Panel | Run 1 | Run 2 |",
        "| --- | ---: | ---: |",
    ]
    for panel, seconds in times.items():
        first = previous["panelWallSeconds"][panel] if previous else seconds
        second = f"{seconds:.2f} s" if previous else "—"
        lines.append(f"| {panel} | {first:.2f} s | {second} |")
    if consistency:
        lines += [
            "",
            (
                f"Across {consistency['phaseComparisons']} phase comparisons, the largest relative ratio change "
                f"was {consistency['maxRelativeRatioChange']:.1%}. "
                f"{len(consistency['changedVerdicts'])} single-run verdicts differed and "
                f"{len(consistency['ratiosOutsideBound'])} ratios exceeded {rules['repeatabilityFloor']:.0%}. "
                "These diagnostics include algorithm-choice and capability-excluded measurements. "
                "Any unstable tax build has insufficient repeatability under this batching protocol and needs a different protocol."
            ),
        ]
    lines += ["", "## Baseline source", ""]
    for baseline, quote in quotes.values():
        first, last = baseline["lineSpan"]
        path = os.path.relpath(ROOT / baseline["sourceFile"], output.resolve())
        lines += [
            f"### {baseline['label']}",
            "",
            f"[`{baseline['sourceFile']}`, lines {first}–{last}]({path}#L{first}-L{last})",
            "",
            "```ts",
            quote,
            "```",
            "",
        ]
    return "\n".join(lines)


def verify_baseline_quotes(document, quotes):
    # Oxfmt may lengthen a fence if the source itself contains triple backticks.
    pattern = rb"^\[`([^`]+)`, lines (\d+)\xe2\x80\x93(\d+)\]\([^\n]+\)\n\n(`{3,})ts\n(.*?)^\4$"
    rendered = re.findall(pattern, document.read_bytes(), re.MULTILINE | re.DOTALL)
    expected = {
        (baseline["sourceFile"].encode(), *baseline["lineSpan"]) for baseline, _ in quotes.values()
    }
    for source, first_bytes, last_bytes, _, quote in rendered:
        first, last = int(first_bytes), int(last_bytes)
        span = (source, first, last)
        if span not in expected:
            raise ValueError(f"Unexpected baseline source or line span in {document}: {span}")
        contents = subprocess.check_output(
            ["sed", "-n", f"{first},{last}p", str(ROOT / source.decode())]
        )
        if quote != contents:
            raise ValueError(f"Baseline quote differs from {source.decode()} lines {first}–{last}")
        expected.remove(span)
    if expected:
        raise ValueError(f"Missing baseline quote in {document}: {expected}")


def write_raw_samples(staging, cells, number, controls):
    relative = f"raw/run-{number}.json"
    path = staging / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    rows = []
    for cell in cells:
        (run,) = cell["runs"]
        rows.append(
            {"cell": cell_key(cell), **{phase: run[phase].pop("samples") for phase in PHASES}}
        )
    rows.sort(
        key=lambda row: (row["cell"][0], row["cell"][1], row["cell"][2] or 0, *row["cell"][3:])
    )
    frontier = [
        {
            "fixture": control["fixture"],
            "workload": control["workload"],
            "samples": {pair: stage.pop("samples") for pair, stage in control["runs"][0].items()},
        }
        for control in controls
    ]
    raw = {"sampleUnit": "milliseconds per timed batch", "cells": rows, "roadFrontier": frontier}
    path.write_bytes(
        json.dumps(raw, sort_keys=True, separators=(",", ":"), allow_nan=False).encode() + b"\n"
    )
    return {"path": relative, "sha256": digest(path)}


def write_report(document, text, quotes):
    document.write_text(text, encoding="utf-8")
    subprocess.run([str(ROOT / "node_modules/.bin/oxfmt"), str(document)], cwd=ROOT, check=True)
    verify_baseline_quotes(document, quotes)


def write_evaluation(staging, output, report, manifest, quotes):
    controls = report["roadFrontier"]
    previous = report.get("firstRun")
    target = None
    if previous and controls:
        target, decisions = frontier_findings(controls)
        manifest.update(frontierTarget=target, decisions=decisions)
    document = staging / "report.md"
    write_report(
        document,
        markdown(
            report["cells"],
            quotes,
            report["run"],
            report["panelWallSeconds"],
            output,
            previous,
            report["consistency"],
            report["buildStability"],
            manifest["protocol"],
            controls,
            report["regressionCheck"],
            target,
        ),
        quotes,
    )
    manifest["reportGeneratorSha256"] = digest(Path(__file__))
    manifest["digests"][document.name] = digest(document)
    manifest_path = staging / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    subprocess.run(
        [str(ROOT / "node_modules/.bin/oxfmt"), str(manifest_path)], cwd=ROOT, check=True
    )


def regenerate_evaluation(output):
    manifest = read_json(output / "manifest.json")
    data = output / "cells.json"
    if manifest["digests"][data.name] != digest(data):
        raise ValueError("The saved cell summaries do not match their digest")
    report = read_json(data)
    captures = manifest["rawCaptures"]
    if len(captures) != 2 or captures != report["rawCaptures"] or "firstRun" not in report:
        raise ValueError("Report regeneration requires both retained capture receipts")
    controls = {(c["fixture"], c["workload"]): c["runs"] for c in report["roadFrontier"]}
    for index, capture_info in enumerate(captures):
        relative = f"raw/run-{index + 1}.json"
        path = output / relative
        if capture_info["path"] != relative or capture_info["sha256"] != digest(path):
            raise ValueError(f"The retained raw samples do not match their digest: {path}")
        raw = read_json(path)
        retained = {(c["fixture"], c["workload"]): c["samples"] for c in raw["roadFrontier"]}
        if retained.keys() != controls.keys():
            raise ValueError(f"The retained frontier controls differ from the summaries: {path}")
        for key, pairs in retained.items():
            for pair, stage in controls[key][index].items():
                samples = pairs[pair]
                actual = median(sample["knotkitMs"] for sample in samples)
                baseline = median(sample["baselineMs"] for sample in samples)
                if actual / baseline != stage["ratio"]:
                    raise ValueError(f"The retained ratio differs for {key} / {pair}: {path}")
    quotes = {}
    for cell in report["cells"]:
        reference = cell["baseline"]
        if reference["label"] in quotes:
            continue
        workload = "rescan" if reference["label"] == BASELINES["rescan"][0] else cell["workload"]
        baseline, source = excerpt(cell["panel"], workload)
        if baseline != reference:
            raise ValueError(f"The baseline source span changed for {reference['label']}")
        quotes[baseline["label"]] = (baseline, source)
    verify_baseline_quotes(output / "report.md", quotes)
    with TemporaryDirectory(prefix="knotkit-tax-report-") as directory:
        staging = Path(directory)
        write_evaluation(staging, output, report, manifest, quotes)
        for filename in ("report.md", "manifest.json"):
            shutil.copyfile(staging / filename, output / filename)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--panel", action="append", choices=PANELS, help="Collect only this panel (repeatable)."
    )
    parser.add_argument("--output", type=Path, help="Override the addressed output directory.")
    parser.add_argument(
        "--compare-with",
        type=Path,
        metavar="CELLS_JSON",
        help="Check a first run and retain its samples.",
    )
    parser.add_argument(
        "--regenerate-report",
        type=Path,
        metavar="DIRECTORY",
        help="Render the report and manifest from a paired artifact's retained captures.",
    )
    args = parser.parse_args()
    if args.regenerate_report:
        if args.panel or args.output or args.compare_with:
            parser.error("--regenerate-report takes only the paired artifact directory.")
        regenerate_evaluation(args.regenerate_report)
        print(args.regenerate_report.resolve())
        return 0
    selected = [panel for panel in PANELS if not args.panel or panel in args.panel]
    version = read_json(ROOT / "packages/package.json")["version"]
    revision = git("rev-parse", "HEAD")
    address = ROOT / "evidence/evaluations/interface-tax" / version / revision[:12]
    complete = len(selected) == len(PANELS)
    scratch = Path(gettempdir()) / "knotkit-interface-tax" / revision[:12]
    scratch /= "all" if complete else "+".join(selected)
    paired_output = address if complete else scratch
    output = args.output or (paired_output if args.compare_with else scratch / "first-capture")
    if output.resolve() == SUPERSEDED.resolve():
        parser.error("The superseded pilot is preserved at its original address.")
    if output.resolve() == address.resolve() and not (complete and args.compare_with):
        parser.error("The addressed artifact requires two complete captures.")
    previous = read_json(args.compare_with) if args.compare_with else None
    rules = protocol()
    run = environment(version, revision)
    cells, quotes, times, controls = [], {}, {}, []
    with TemporaryDirectory(prefix="knotkit-tax-") as directory:
        staging = Path(directory)
        for panel in selected:
            print(f"Measuring {panel} ({PANELS[panel]})", flush=True)
            started = monotonic()
            raw = capture(
                "node",
                staging / "vitest.json",
                directory=ROOT / "problems" / panel,
                filenames=[f"__tests__/bench/{panel}.bench.ts"],
                pattern=r"interface tax / ",
                options=(
                    "--experimental.viteModuleRunner=false",
                    "--experimental.nodeLoader=false",
                ),
                env={
                    "NODE_OPTIONS": f"--conditions=@knotkit/source --import=../../{SOURCE_LOADER}",
                    "KNOTKIT_TAX_BUILD_INVOCATIONS": str(rules["buildInvocationsPerSample"]),
                },
            )
            times[panel] = round(monotonic() - started, 3)
            if panel == "road-network":
                controls = frontier_controls(raw, rules)
            entries, sources = panel_cells(panel, raw, rules)
            cells.extend(entries)
            quotes.update(sources)
            print(f"{panel} produced {len(entries)} cells in {times[panel]:.2f} s", flush=True)
        raw_captures = [write_raw_samples(staging, cells, 2 if previous else 1, controls)]
        if previous:
            (first_raw,) = previous["rawCaptures"]
            first_path = args.compare_with.parent / "raw/run-1.json"
            if first_raw["path"] != "raw/run-1.json" or first_raw["sha256"] != digest(first_path):
                raise ValueError("The first capture's raw samples do not match its digest")
            shutil.copyfile(first_path, staging / first_raw["path"])
            raw_captures.insert(0, first_raw)
        cells, consistency = compare_runs(previous, cells, run, rules)
        controls = compare_frontiers(previous, controls, rules)
        regressions = regression_check(cells, rules) if previous else None
        stability = build_stability(cells) if previous else None
        report = {
            "runtime": f"{run['runtime']} {run['runtimeVersion']}",
            "machine": run["machine"],
            "revision": f"{revision[:12]} ({run['workingTree']})",
            "repeats": REPEATS,
            "repetitionLabel": "run 2 p50s" if previous else "run 1 p50s",
            "run": run,
            "panelWallSeconds": times,
            "cells": cells,
            "roadFrontier": controls,
            "regressionCheck": regressions,
            "consistency": consistency,
            "algorithmAudit": {
                key: audit for key, audit in ALGORITHM_AUDIT.items() if audit["panel"] in selected
            },
            "buildStability": stability,
            "rawCaptures": raw_captures,
        }
        if previous:
            report["firstRun"] = {key: previous[key] for key in ("run", "panelWallSeconds")}
            report["supersedes"] = SUPERSEDED.relative_to(ROOT).as_posix()
        data = staging / "cells.json"
        save_and_render(report, data)
        manifest = {
            "protocol": rules,
            "run": run,
            "panelWallSeconds": times,
            "registrationOrder": {panel: PANELS[panel] for panel in selected},
            "consistency": consistency,
            "buildStability": stability,
            "rawCaptures": raw_captures,
            "regressionCheck": regressions,
            "digests": {data.name: digest(data)},
        }
        if previous:
            manifest["firstRun"] = {key: previous[key] for key in ("run", "panelWallSeconds")}
            manifest["supersedes"] = report["supersedes"]
        write_evaluation(staging, output, report, manifest, quotes)
        output.mkdir(parents=True, exist_ok=True)
        (output / "raw").mkdir(exist_ok=True)
        for capture_info in raw_captures:
            path = capture_info["path"]
            shutil.copyfile(staging / path, output / path)
        for filename in ("cells.json", "report.md", "manifest.json"):
            shutil.copyfile(staging / filename, output / filename)
    print(output.resolve())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

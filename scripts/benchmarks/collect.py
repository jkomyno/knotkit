"""Collect timings from Knotkit's benchmarks under `bun test` and render the gallery."""

import argparse
import json
import math
import os
import platform
import re
import subprocess
from pathlib import Path
from typing import NamedTuple

from report import ROOT, save_and_render

PACKAGES = ROOT / "packages"
REPEATS = 5
RECORD_PREFIX = "knotkit-benchmark "


class Workload(NamedTuple):
    test: str
    title: str
    detail: str
    knotkit: dict[str, str]
    baselines: dict[str, str]


DEQUE = {"array": "Array deque", "float64-array": "Float64 deque"}
FIFO = {
    "Array push/shift": "Array.push / shift",
    "denque": "denque",
    "pre-sized Int32Array cursors": "Pre-sized Int32Array",
}
HEAP = {"closure BinaryHeap": "Binary heap", "closure KHeap(4)": "4-ary heap"}
HEAP_BUILD = {f"{name} (Floyd)": label for name, label in HEAP.items()}
PRIORITY_QUEUE = {
    "closure binary PQ": "Binary indexed queue",
    "closure k=4 PQ": "4-ary indexed queue",
}
SNAPSHOT_SET = {"snapshotSet": "Snapshot set"}
SET_COPIES = {"naive Set/Map": "Set copies in a Map"}
DISJOINT_SET = {
    "objectDisjointSet": "Object",
    "structOfArraysDisjointSet": "Struct of arrays",
    "indexedDisjointSet": "Dense integer index",
}
MAP_OF_SETS = {"naive Map<T, Set<T>>": "Map of Sets"}
BITSET_KINDS = {"roaring": "Roaring", "dense": "Dense"}
TRIE = {"uncompressedSegmentedTrie": "Segmented trie", "compressedSegmentedTrie": "Compressed trie"}
STRING_MAP = {"Map<string, number>": "Map"}

COMPARISONS = [
    (
        "deque",
        "deque",
        "Deque",
        [
            Workload(
                f"first-in first-out stream (N = {size:,})",
                "Fill and drain a FIFO",
                f"{size:,} numbers",
                DEQUE,
                FIFO,
            )
            for size in [1_000, 100_000]
        ]
        + [
            Workload(
                "sliding-window sum (window = 1,000, N = 100,000)",
                "Sliding-window sum",
                "100,000 numbers, window of 1,000",
                DEQUE,
                {"Array push/shift": "Array.push / shift", "denque": "denque"},
            ),
            Workload(
                "both-ends traffic (N = 100,000)",
                "Push and pop at both ends",
                "100,000 input numbers",
                DEQUE,
                {
                    "Array unshift/push/pop/shift": "Array front and back methods",
                    "denque": "denque",
                },
            ),
            Workload(
                "full iteration (N = 100,000)",
                "Full iteration",
                "100,000 stored numbers",
                DEQUE,
                {"Array": "Array"},
            ),
        ],
    ),
    (
        "heap",
        "heap",
        "Heap",
        [
            Workload(
                "construction (N = 10,000)",
                "Heapify",
                "10,000 unsorted numbers",
                HEAP_BUILD,
                {"heap-js reference (Floyd)": "heap-js"},
            ),
            Workload(
                "push N (N = 10,000, fresh heap per iteration)",
                "Repeated push",
                "10,000 numbers",
                HEAP,
                {"heap-js reference": "heap-js"},
            ),
            Workload(
                "construct-and-drain, combined (N = 10,000, fresh structures per iteration)",
                "Heapify and drain",
                "10,000 numbers in sorted order",
                HEAP,
                {
                    "heap-js reference": "heap-js",
                    "copy-and-sort baseline (sort, then index-walk)": "Array copy, sort, and iterate",
                },
            ),
        ],
    ),
    (
        "heap",
        "priority-queue",
        "Indexed priority queue",
        [
            Workload(
                "construction and drain (N = 10,000, fresh queue per iteration)",
                "Build and drain",
                "10,000 key-value pairs",
                PRIORITY_QUEUE,
                {"heap-js reference": "heap-js"},
            ),
            Workload(
                "updateKey sweep (N = 1,000, build + N updates combined, fresh queue per iteration)",
                "Build and update every key",
                "1,000 entries, 1,000 updates",
                PRIORITY_QUEUE,
                {
                    "heap-js reference (remove+push, unindexed)": "heap-js with linear remove + push"
                },
            ),
        ],
    ),
    (
        "cache",
        "cache",
        "Least-recently-used cache",
        [
            Workload(
                f"read-through replay (trace = {trace}, capacity = 1,000)",
                title,
                detail,
                {
                    "least-recently-used": "Knotkit LRU",
                    "custom (least-recently-used policy)": "Custom LRU policy",
                },
                {
                    "naive Map least-recently-used": "Map with LRU eviction",
                    "lru-cache": "lru-cache",
                },
            )
            for trace, title, detail in [
                (
                    "zipf",
                    "Skewed access",
                    "50,000 requests over 10,000 keys, capacity 1,000",
                ),
                (
                    "scan",
                    "Warm keys followed by a scan",
                    "22,700 requests, capacity 1,000",
                ),
            ]
        ],
    ),
    (
        "bitset",
        "bitset",
        "Integer bitset",
        [
            Workload(
                "membership and insertion",
                "Build and probe membership",
                "100,000 input IDs, 1,000 probes, universe of 4 million",
                {
                    f"kind = {kind}, n = 100000": label
                    for kind, label in BITSET_KINDS.items()
                },
                {"Set<number>, n = 100000": "Set"},
            ),
            Workload(
                "ascending iteration and rank",
                "Visit IDs in ascending order",
                "100,000 input IDs",
                {
                    f"iterate, kind = {kind}, n = 100000": label
                    for kind, label in BITSET_KINDS.items()
                },
                {"[...set].sort, n = 100000": "Set copy, sort, and iterate"},
            ),
            Workload(
                "set algebra and range writes",
                "Intersection cardinality",
                "Two 100,000-ID ranges with 50,000 IDs in common",
                {
                    f"intersectionSize, kind = {kind}": label
                    for kind, label in BITSET_KINDS.items()
                },
                {
                    "intersectionSize, Set loop": "Set membership loop",
                    "intersectionSize, Set.intersection().size": "Set.intersection().size",
                },
            ),
        ],
    ),
    (
        "disjoint-set",
        "disjoint-set",
        "Disjoint set",
        [
            Workload(
                "construct (N = 100,000)",
                "Construct singleton sets",
                "100,000 distinct integers",
                DISJOINT_SET,
                MAP_OF_SETS,
            ),
            Workload(
                "unite scattered (N = 100,000)",
                "Build and merge scattered pairs",
                "100,000 distinct integers",
                DISJOINT_SET,
                MAP_OF_SETS,
            ),
        ],
    ),
    (
        "frequency-table",
        "frequency-table",
        "Frequency table",
        [
            Workload(
                "prefixSum (capacity = 4096, point updates and reads = 512)",
                "Update and sum prefixes",
                "512 update/query pairs over 4,096 buckets",
                {"fenwick": "Fenwick", "flat": "Flat"},
                {"flat histogram": "Uint32Array with prefix scan"},
            ),
            Workload(
                "count (capacity = 4096, point reads = 512)",
                "Read individual counts",
                "512 lookups over 4,096 prefilled buckets",
                {"fenwick": "Fenwick", "flat": "Flat"},
                {"flat histogram": "Uint32Array direct read"},
            ),
        ],
    ),
    (
        "graph",
        "graph",
        "Graph traversal",
        [
            Workload(
                f"breadthFirstSearch (n = 100,000, m / n = {degree})",
                "Breadth-first search",
                f"100,000 vertices, {degree} outgoing edges per vertex on average",
                {
                    "kind = compressed-sparse-row": "Compressed sparse row",
                    "kind = adjacency-list": "Adjacency list",
                },
                {"hand-rolled CSR loop, same outputs": "Typed-array CSR loop"},
            )
            for degree in [1.3, 10]
        ],
    ),
    (
        "inverted-index",
        "inverted-index",
        "Inverted index",
        [
            Workload(
                "build (records = 8192, keys per record = 3)",
                "Build the index",
                "8,192 records, three keys per record",
                {"packed": "Packed postings"},
                {"Map of arrays": "Map of arrays"},
            ),
            Workload(
                "postings (records = 8192, matching records = 256)",
                "Walk one posting list",
                "256 matching record IDs",
                {"packed": "Packed postings"},
                {"Map of arrays": "Map of arrays"},
            ),
            Workload(
                "forEachAny (records = 8192, query keys = 5)",
                "Walk the union in sorted order",
                "Five query keys over 8,192 records",
                {"packed": "Packed postings"},
                {"Map of arrays + Set + sort": "Map of arrays, Set, and sort"},
            ),
        ],
    ),
    (
        "ordered-map",
        "ordered-map",
        "Ordered map",
        [
            Workload(
                "at (size = 16384, reads = 1024)",
                "Read keys by rank",
                "1,024 lookups over 16,384 prebuilt entries",
                {"b-tree": "B-tree", "indexed-skip-list": "Indexed skip list"},
                {"sorted array": "Sorted array direct read"},
            ),
        ],
    ),
    (
        "snapshot-set",
        "snapshot-set",
        "Snapshot set",
        [
            Workload(
                "mutate, no snapshots (N = 100,000)",
                "Mutate without snapshots",
                "Build and mutate 100,000 elements",
                SNAPSHOT_SET,
                SET_COPIES,
            ),
            Workload(
                "mutate with a snapshot every 10000 operations (N = 100,000)",
                "Mutate with snapshots",
                "100,000 elements, one snapshot every 10,000 mutations",
                SNAPSHOT_SET,
                SET_COPIES,
            ),
            Workload(
                "hasAt against the oldest snapshot after churn (N = 100,000)",
                "Read oldest snapshot after churn",
                "100,000 elements, three delete/reinsert passes",
                SNAPSHOT_SET,
                SET_COPIES,
            ),
        ],
    ),
    (
        "sorted-merge",
        "sorted-merge",
        "Sorted merge",
        [
            Workload(
                "mergeSorted (source = posting lists, sources = 8, prefix = 32)",
                "Read a short sorted prefix",
                "First 32 IDs across eight lists with 32,768 IDs",
                {"lazy merge": "Lazy merge"},
                {"materialize and sort": "Array materialize and sort"},
            ),
        ],
    ),
    (
        "trie",
        "segmented-trie",
        "Segmented trie",
        [
            Workload(
                "construct (N = 100,000)",
                "Build from string keys",
                "100,000 keys and numeric values",
                TRIE,
                STRING_MAP,
            ),
            Workload(
                "exact get of stored keys (N = 100,000)",
                "Exact lookup",
                "10,000 lookups over 100,000 keys, including trie key splitting",
                TRIE,
                STRING_MAP,
            ),
            Workload(
                "longestPrefix slug queries (N = 100,000)",
                "Look up keys with an appended segment",
                "10,000 queries over 100,000 keys",
                {f"{name}, hits": label for name, label in TRIE.items()},
                {"naive Set slice-and-rejoin, hits": "Set with split and rejoin"},
            ),
            Workload(
                "longestPrefix slug queries (N = 100,000)",
                "Look up keys with a replaced segment",
                "10,000 queries with an altered final segment",
                {f"{name}, misses": label for name, label in TRIE.items()},
                {"naive Set slice-and-rejoin, misses": "Set with split and rejoin"},
            ),
        ],
    ),
]


def capture(*, directory=PACKAGES, filenames=None, pattern=None, env=None):
    """Run each benchmark file under `bun test` REPEATS times and read the record every comparison prints.

    Returns {resolved file: {test title: {"meta", "options", "groups"}}}, where each group maps a
    task name to its statistics, one group per `bench.compare` call and repeat, in run order.
    """
    if filenames is None:
        filenames = list(
            {
                f"{module}/__tests__/bench/{bench}.bench.ts": None
                for module, bench, _, _ in COMPARISONS
            }
        )
    if pattern is None:
        test_names = sorted(
            {row.test for _, _, _, workloads in COMPARISONS for row in workloads}
        )
        pattern = "(?:" + "|".join(re.escape(title) for title in test_names) + ")$"
    files = {}
    for filename in filenames:
        completed = subprocess.run(
            [
                "bun",
                "test",
                "--conditions=@knotkit/source",
                f"--rerun-each={REPEATS}",
                "--test-name-pattern",
                pattern,
                f"./{filename}",
            ],
            cwd=directory,
            env={**os.environ, "LC_ALL": "en_US.UTF-8", **(env or {})},
            check=True,
            stdout=subprocess.PIPE,
            text=True,
        )
        tests = {}
        for line in completed.stdout.splitlines():
            if not line.startswith(RECORD_PREFIX):
                print(line)
                continue
            record = json.loads(line[len(RECORD_PREFIX) :])
            test = tests.setdefault(
                record["title"],
                {"meta": record["meta"], "options": record["options"], "groups": []},
            )
            test["groups"].append({task["name"]: task for task in record["tasks"]})
        if not tests:
            # The harness and this collector share the record prefix, and a silent
            # mismatch would paint a figure from an empty record.
            raise ValueError(f"{filename} printed no {RECORD_PREFIX.strip()} record")
        files[(directory / filename).resolve()] = tests
    return files


def collect(files):
    charts = []
    for module, bench, title, workloads in COMPARISONS:
        source = PACKAGES / module / "__tests__" / "bench" / f"{bench}.bench.ts"
        tests = files[source]
        panels = []
        for spec in workloads:
            if spec.test not in tests:
                raise ValueError(f"{source.name} did not report {spec.test}")
            group_anchor = next(iter(spec.knotkit))
            groups = [
                {name: task["p50"] for name, task in group.items()}
                for group in tests[spec.test]["groups"]
                if group_anchor in group
            ]
            if len(groups) != REPEATS:
                raise ValueError(
                    f"{source.name} expected {REPEATS} groups for {spec.title}, got {len(groups)}"
                )
            rows = []
            for series, baseline in [(spec.knotkit, False), (spec.baselines, True)]:
                for name, label in series.items():
                    if any(name not in group for group in groups):
                        raise ValueError(f"{source.name} is missing the series {name}")
                    values = [group[name] for group in groups]
                    if any(not math.isfinite(value) or value <= 0 for value in values):
                        raise ValueError(
                            f"{source.name} contains an invalid timing for {name}"
                        )
                    rows.append(
                        {"label": label, "baseline": baseline, "milliseconds": values}
                    )
            panels.append({"title": spec.title, "detail": spec.detail, "rows": rows})
        charts.append({"id": bench, "title": title, "workloads": panels})
    return charts


def machine():
    system = f"{platform.system()} {platform.release()} {platform.machine()}"
    if platform.system() == "Darwin":
        cpu = subprocess.check_output(
            ["sysctl", "-n", "machdep.cpu.brand_string"], text=True
        ).strip()
    else:
        cpu = platform.processor()
    return f"{cpu} · {system}" if cpu else system


def make_report(comparisons):
    version = subprocess.check_output(["bun", "--version"], text=True).strip()
    revision = subprocess.check_output(
        ["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, text=True
    ).strip()
    changed_packages = subprocess.check_output(
        ["git", "status", "--porcelain", "--", "packages", "bun.lock"],
        cwd=ROOT,
        text=True,
    )
    return {
        "runtime": f"Bun {version}",
        "machine": machine(),
        "revision": f"{revision} + local benchmark changes"
        if changed_packages
        else revision,
        "repeats": REPEATS,
        "repetitionLabel": "repeats",
        "comparisons": comparisons,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--output", type=Path, default=ROOT / "evidence/benchmarks/results.json"
    )
    args = parser.parse_args()
    save_and_render(make_report(collect(capture())), args.output)


if __name__ == "__main__":
    main()

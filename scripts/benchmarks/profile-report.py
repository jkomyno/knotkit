# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib==3.11.2"]
# ///

"""Render paired Bun CPU samples as flame graphs, a Speedscope file, and a timing comparison."""

import argparse
import json
import subprocess
from pathlib import Path
from statistics import median

import matplotlib

matplotlib.use("Agg")
from matplotlib import pyplot as plt
from matplotlib.ticker import FixedLocator, FuncFormatter


def render(directory: Path, flamegraph: Path) -> None:
    frames = []
    frame_ids = {}
    profiles = []
    ratios = {}
    runtimes = set()
    for raw in sorted((directory / "raw").glob("*.json")):
        record = json.loads(raw.read_text())
        runtimes.add(record["runtime"])
        candidate, reference = record["results"]
        if raw.stem == record["module"]:
            ratios[record["chartLabel"]] = median(candidate["milliseconds"]) / median(reference["milliseconds"])
        folded = []
        for row in (candidate, reference):
            samples, weights = [], []
            for group in row["stacks"]:
                stack = group["stack"]
                ids = []
                for label in stack:
                    if label not in frame_ids:
                        frame_ids[label] = len(frames)
                        frames.append({"name": label})
                    ids.append(frame_ids[label])
                samples.append(ids)
                weights.append(group["weight"])
                folded.append(";".join([row["name"], *stack]) + f" {group['weight']}")
            profiles.append({
                "type": "sampled", "name": f"{raw.stem} / {row['name']}", "unit": "none",
                "startValue": 0, "endValue": sum(weights), "samples": samples, "weights": weights,
            })
        with (directory / (raw.stem + ".svg")).open("w") as out:
            subprocess.run(
                ["perl", str(flamegraph), "--hash", "--colors", "hot", "--countname", "samples",
                 "--title", raw.stem, "--subtitle", "Each series sampled for 800 ms; width shows sample count"],
                input="\n".join(folded) + "\n", stdout=out, text=True, check=True,
            )

    document = {"$schema": "https://www.speedscope.app/file-format-schema.json",
                "name": "Knotkit module survey", "shared": {"frames": frames}, "profiles": profiles}
    (directory / "profiles.speedscope.json").write_text(json.dumps(document) + "\n")

    labels = sorted(ratios, key=ratios.get)
    fig, ax = plt.subplots(figsize=(10.8, 5.6), layout="constrained")
    for y, label in enumerate(labels):
        ratio = ratios[label]
        color = "#a84026" if ratio > 1 else "#13736b"
        ax.plot([1, ratio], [y, y], lw=2, color=color)
        ax.scatter(ratio, y, s=40, color=color, zorder=3)
        ax.annotate(f"{ratio:.2g}×", (ratio, y), xytext=(7, 0),
                    textcoords="offset points", va="center", fontsize=9,
                    bbox={"facecolor": "white", "edgecolor": "none", "pad": 1})
    ax.set_yticks(range(len(labels)), labels)
    ax.invert_yaxis()
    ax.axvline(1, color="#666666", lw=1, ls="--")
    ax.set_xscale("log", base=2)
    ax.set_xlim(min(ratios.values()) / 1.5, max(ratios.values()) * 2)
    ax.xaxis.set_major_locator(FixedLocator([0.25, 0.5, 1, 2, 4, 8, 16, 32, 64, 128]))
    ax.xaxis.set_major_formatter(FuncFormatter(lambda x, _: f"{x:g}×"))
    ax.set_xlabel("Knotkit time / reference time per workload  ·  1× = equal time")
    ax.set_title(f"{len(ratios)} benchmark workloads on {', '.join(sorted(runtimes))}", loc="left", weight="bold")
    ax.grid(axis="x", alpha=0.2)
    ax.spines[["top", "right", "left"]].set_visible(False)
    fig.savefig(directory / "relative-time.png", dpi=160)
    plt.close(fig)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("flamegraph", type=Path, help="Path to FlameGraph's flamegraph.pl")
    args = parser.parse_args()
    render(args.directory, args.flamegraph)

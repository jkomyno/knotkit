# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib==3.11.2"]
# ///

import argparse
import json
from math import isfinite
from pathlib import Path
from statistics import median
from textwrap import fill
from typing import NotRequired, TypedDict

import matplotlib

matplotlib.use("Agg")

from matplotlib import pyplot as plt
from matplotlib.axes import Axes
from matplotlib.lines import Line2D
from matplotlib.ticker import LogLocator, MaxNLocator, NullFormatter


class Row(TypedDict):
    label: str
    baseline: bool
    milliseconds: NotRequired[list[float]]
    medianMs: NotRequired[float]
    rangeMs: NotRequired[list[float]]


class Workload(TypedDict):
    title: str
    detail: str
    rows: list[Row]


class Comparison(TypedDict):
    id: str
    title: str
    workloads: list[Workload]


class Report(TypedDict):
    runtime: str
    machine: str
    revision: str
    repeats: int
    repetitionLabel: NotRequired[str]
    unit: NotRequired[str]
    comparisons: list[Comparison]


KNOTKIT_COLOR = "#235cc4"
BASELINE_COLOR = "#536785"
INK = "#13233d"
MUTED = "#485976"


def duration(milliseconds: float) -> str:
    if milliseconds >= 1_000:
        return f"{milliseconds / 1_000:.3g} s"
    if milliseconds >= 1:
        return f"{milliseconds:.3g} ms"
    if milliseconds >= 0.001:
        return f"{milliseconds * 1_000:.3g} µs"
    if milliseconds == 0:
        return "0"
    return f"{milliseconds * 1_000_000:.3g} ns"


def plot_workload(axis: Axes, workload: Workload, repeats: int, unit: str) -> None:
    lows, highs = [], []
    for index, row in enumerate(workload["rows"]):
        if "milliseconds" in row:
            times = row["milliseconds"]
            if len(times) != repeats:
                raise ValueError(f"Invalid sample count for {workload['title']} / {row['label']}")
            low, middle, high = min(times), median(times), max(times)
            values = times
        else:
            low, high = row["rangeMs"]
            middle = row["medianMs"]
            values = (low, middle, high)
        if not all(isfinite(time) and time > 0 for time in values) or not low <= middle <= high:
            raise ValueError(f"Invalid timings for {workload['title']} / {row['label']}")
        lows.append(low)
        highs.append(high)
        color = BASELINE_COLOR if row["baseline"] else KNOTKIT_COLOR
        marker = "D" if row["baseline"] else "o"
        axis.errorbar(
            middle,
            index,
            xerr=[[middle - low], [high - middle]],
            fmt=marker,
            color=color,
            markersize=7,
            capsize=3,
            elinewidth=1.6,
            markeredgewidth=1.2,
            zorder=3,
        )
        axis.text(
            1.17,
            index,
            duration(middle),
            transform=axis.get_yaxis_transform(),
            ha="right",
            va="center",
            fontsize=10,
            fontweight="bold",
            color=color,
        )

    axis.set_yticks(
        range(len(workload["rows"])),
        [fill(row["label"], 29) for row in workload["rows"]],
    )
    axis.set_ylim(len(workload["rows"]) - 0.45, -0.55)
    axis.tick_params(axis="y", length=0, pad=12, labelsize=10)
    axis.tick_params(axis="x", which="both", length=0, pad=6)
    axis.grid(False, axis="y")
    axis.spines["left"].set_visible(False)

    low, high = min(lows), max(highs)
    if high / low >= 8:
        axis.set_xscale("log")
        axis.set_xlim(low * 0.73, high * 1.35)
        subs = (1, 2, 5) if high / low < 100 else (1,)
        axis.xaxis.set_major_locator(LogLocator(subs=subs, numticks=7))
        axis.xaxis.set_minor_formatter(NullFormatter())
        axis.set_xlabel(f"Time per {unit}, log scale", fontsize=8.5)
    else:
        axis.set_xlim(0, high * 1.10)
        axis.xaxis.set_major_locator(MaxNLocator(nbins=5))
        axis.set_xlabel(f"Time per {unit}", fontsize=8.5)
    axis.xaxis.set_major_formatter(lambda value, _: duration(value))


def plot_comparison(comparison: Comparison, report: Report, target: Path) -> None:
    workloads = comparison["workloads"]
    details = [fill(workload["detail"], 102) for workload in workloads]
    row_heights = [
        sum(
            0.31 + 0.16 * fill(row["label"], 29).count("\n") for row in workload["rows"]
        )
        for workload in workloads
    ]
    panel_headers = [0.53 + 0.17 * detail.count("\n") for detail in details]
    header, gap, footer = 1.33, 0.52, 0.34
    height = (
        header + footer + sum(h + r + gap for h, r in zip(panel_headers, row_heights))
    )
    fig = plt.figure(figsize=(9.7, height), dpi=150)

    fig.text(
        0.045,
        1 - 0.25 / height,
        comparison["title"],
        va="top",
        fontsize=23,
        fontweight="bold",
        color=INK,
    )
    context = (
        f"{report['runtime']}  ·  {report['machine']}  ·  "
        f"{report['repeats']} {report.get('repetitionLabel', 'runs')}"
    )
    fig.text(0.045, 1 - 0.65 / height, context, va="top", fontsize=10, color=MUTED)
    symbols = [
        Line2D(
            [], [], color=KNOTKIT_COLOR, marker="o", linestyle="none", label="Knotkit"
        ),
        Line2D(
            [], [], color=BASELINE_COLOR, marker="D", linestyle="none", label="Baseline"
        ),
    ]
    fig.legend(
        handles=symbols,
        ncols=2,
        frameon=False,
        loc="upper left",
        bbox_to_anchor=(0.037, 1 - 0.93 / height),
        fontsize=10,
    )
    fig.text(
        0.955,
        1 - 1.12 / height,
        "Points show medians  ·  Lines span min to max  ·  Lower is better",
        ha="right",
        va="center",
        fontsize=9,
        color=MUTED,
    )
    fig.add_artist(
        Line2D(
            [0.045, 0.955],
            [1 - 1.27 / height] * 2,
            transform=fig.transFigure,
            color="#c8d2e1",
            linewidth=0.8,
        )
    )

    top = height - header
    for workload, detail, panel_header, row_height in zip(
        workloads, details, panel_headers, row_heights
    ):
        fig.text(
            0.045,
            (top - 0.12) / height,
            workload["title"],
            va="top",
            fontsize=14,
            fontweight="bold",
            color=INK,
        )
        fig.text(
            0.045, (top - 0.35) / height, detail, va="top", fontsize=9, color=MUTED
        )
        bottom = top - panel_header - row_height
        axis = fig.add_axes((0.30, bottom / height, 0.56, row_height / height))
        plot_workload(axis, workload, report["repeats"], report.get("unit", "workload"))
        top = bottom - gap

    fig.text(
        0.045,
        0.19 / height,
        f"Source revision {report['revision']}",
        fontsize=8,
        color=MUTED,
    )
    fig.savefig(target)
    plt.close(fig)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Render a Knotkit benchmark JSON report."
    )
    parser.add_argument("report", type=Path)
    path = parser.parse_args().report
    report = json.loads(path.read_text(encoding="utf-8"))
    if "comparisons" not in report:
        from interface_overhead import comparison_charts

        report["comparisons"] = comparison_charts(report["cells"], report["algorithmAudit"])
    style = Path(__file__).resolve().parent.parent / "demos" / "knotkit.mplstyle"
    with plt.style.context(
        [style, {"font.family": "DejaVu Sans", "text.parse_math": False}]
    ):
        for comparison in report["comparisons"]:
            target = path.with_name(f"{comparison['id']}.png")
            plot_comparison(comparison, report, target)
            print(target)


if __name__ == "__main__":
    main()

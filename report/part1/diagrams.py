"""Draw the two architecture figures of the Part 1 report (matplotlib only).

Usage:
    python report/part1/diagrams.py      # writes report/part1/fig_architecture.png, fig_dataflow.png
"""
from pathlib import Path

import matplotlib

matplotlib.use("Agg")  # no window; just write files
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch  # noqa: E402

HERE = Path(__file__).parent
plt.rcParams["font.family"] = "Times New Roman"

BLUE, GREEN, GREY, ORANGE = "#dbe8f6", "#e2f0d9", "#f2f2f2", "#fbe5d6"


def box(ax, x, y, w, h, text, color, size=9.5, bold=False):
    """Rounded box with centred text; (x, y) is the lower-left corner."""
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.02,rounding_size=0.08",
                                facecolor=color, edgecolor="black", linewidth=0.8))
    ax.text(x + w / 2, y + h / 2, text, ha="center", va="center", fontsize=size,
            fontweight="bold" if bold else "normal")


def arrow(ax, start, end, text="", style="-|>"):
    ax.add_patch(FancyArrowPatch(start, end, arrowstyle=style, mutation_scale=12, linewidth=1, color="black"))
    if text:
        ax.text((start[0] + end[0]) / 2 - 0.15, (start[1] + end[1]) / 2 + 0.1, text,
                ha="center", va="bottom", fontsize=9, style="italic")


def node(ax, x, y, name, roles):
    """One laptop: role boxes on top, an executor JVM with 4 task threads, and its data copy."""
    ax.add_patch(FancyBboxPatch((x, y), 3.6, 2.6, boxstyle="round,pad=0.02,rounding_size=0.1",
                                facecolor="white", edgecolor="black", linewidth=1.2))
    ax.text(x + 0.15, y + 2.35, name, fontsize=11, fontweight="bold", va="center")
    for i, (label, color) in enumerate(roles):
        box(ax, x + 0.15, y + 1.6 - i * 0.55, 3.3, 0.45, label, color)
    box(ax, x + 0.15, y + 0.1, 3.3, 0.85, "", GREEN)
    ax.text(x + 1.8, y + 0.78, "Executor JVM (shared memory)", ha="center", fontsize=9)
    for t in range(4):
        box(ax, x + 0.3 + t * 0.8, y + 0.18, 0.65, 0.38, f"T{t + 1}", "white", size=9)
    box(ax, x + 0.15, y - 0.6, 3.3, 0.42, "local copy of the CSV", GREY)


def architecture():
    fig, ax = plt.subplots(figsize=(7.2, 3.4))
    ax.set_xlim(0, 12)
    ax.set_ylim(-0.9, 4.2)
    ax.axis("off")

    node(ax, 0.2, 0.5, "PC-1", [("Spark Master", BLUE), ("Driver: collect, sort, write", ORANGE)])
    node(ax, 4.2, 0.5, "PC-2", [("Spark Worker", BLUE)])
    node(ax, 8.2, 0.5, "PC-3", [("Spark Worker", BLUE)])

    ax.add_patch(FancyBboxPatch((0.2, 3.6), 11.6, 0.45, boxstyle="round,pad=0.02",
                                facecolor=GREY, edgecolor="black", linewidth=0.8))
    ax.text(6, 3.82, "Private LAN: task launch, heartbeats, shuffle blocks, results",
            ha="center", va="center", fontsize=10)
    for x in (2.0, 6.0, 10.0):
        arrow(ax, (x, 3.1), (x, 3.6), style="<|-|>")
    fig.tight_layout()
    fig.savefig(HERE / "fig_architecture.png", dpi=220)
    plt.close(fig)


def dataflow():
    fig, ax = plt.subplots(figsize=(7.4, 3.1))
    ax.set_xlim(0, 12)
    ax.set_ylim(0, 4.2)
    ax.axis("off")

    box(ax, 0.0, 1.55, 1.6, 1.1, "2019-Oct.csv\n5.67 GB\n43 splits", GREY)
    box(ax, 2.0, 1.55, 1.8, 1.1, "parse, validate,\nclean\n(no shuffle)", BLUE)
    box(ax, 4.2, 1.55, 1.3, 1.1, "cache\ncleaned\nrows", GREEN)

    box(ax, 6.6, 3.0, 2.8, 0.95, "group by category,\nbrand, hour, product", BLUE)
    box(ax, 6.6, 1.65, 2.8, 0.95, "hash by user_session,\nper-session totals", ORANGE)
    box(ax, 6.6, 0.3, 2.8, 0.95, "count rows\n(summary)", BLUE)
    box(ax, 10.0, 1.55, 2.0, 1.1, "driver:\ncollect, sort,\nwrite 8 CSVs", ORANGE)

    arrow(ax, (1.6, 2.1), (2.0, 2.1))
    arrow(ax, (3.8, 2.1), (4.2, 2.1))
    arrow(ax, (5.5, 2.35), (6.6, 3.45), "shuffle")
    arrow(ax, (5.5, 2.1), (6.6, 2.1), "shuffle")
    arrow(ax, (5.5, 1.85), (6.6, 0.75))
    for y in (3.45, 2.1, 0.75):
        arrow(ax, (9.4, y), (10.0, 2.1))
    ax.text(11.0, 1.15, "small results", ha="center", fontsize=9, style="italic")
    fig.tight_layout()
    fig.savefig(HERE / "fig_dataflow.png", dpi=220)
    plt.close(fig)


if __name__ == "__main__":
    architecture()
    dataflow()
    print("wrote", HERE / "fig_architecture.png", "and", HERE / "fig_dataflow.png")

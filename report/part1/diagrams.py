"""Draw the design figures of the Part 1 report (matplotlib only).

Usage:
    python report/part1/diagrams.py      # writes fig_architecture.png, fig_taskgraph.png, fig_pcam.png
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


def arrow(ax, start, end, text="", style="-|>", size=12, width=1.0):
    ax.add_patch(FancyArrowPatch(start, end, arrowstyle=style, mutation_scale=size, linewidth=width, color="black"))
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
    """Mapping onto hardware: three laptops, each with one executor of 4 task threads."""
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


def task_graph():
    """Task-dependency graph of one run: which steps depend on which, and how many tasks each has."""
    fig, ax = plt.subplots(figsize=(7.4, 3.0))
    ax.set_xlim(-0.1, 12.2)
    ax.set_ylim(0, 4.3)
    ax.axis("off")

    box(ax, 0.0, 1.6, 1.6, 1.1, "2019-Oct.csv\n5.67 GB", GREY)
    box(ax, 2.0, 1.6, 2.3, 1.1, "Step 1: read, check,\nclean, partial totals\n43 tasks (1 per block)", BLUE)
    box(ax, 6.0, 3.05, 3.1, 1.05, "Step 2a: totals by category,\nbrand, hour, product\n48 tasks each", GREEN)
    box(ax, 6.0, 1.6, 3.1, 1.05, "Step 2b: group by session,\nabandonment and bots\n48 tasks", ORANGE)
    box(ax, 6.0, 0.15, 3.1, 1.05, "Step 2c: count rows\n(run summary)", GREEN)
    box(ax, 9.8, 1.6, 2.2, 1.1, "Step 3: main program\ncollects, sorts,\nwrites 8 files", ORANGE)

    arrow(ax, (1.6, 2.15), (2.0, 2.15))
    arrow(ax, (4.3, 2.4), (6.0, 3.55), "exchange")
    arrow(ax, (4.3, 2.15), (6.0, 2.15), "exchange")
    arrow(ax, (4.3, 1.9), (6.0, 0.7))
    for y in (3.55, 2.15, 0.7):
        arrow(ax, (9.1, y), (9.8, 2.15))
    ax.text(10.9, 1.2, "gather", ha="center", fontsize=9, style="italic")
    fig.tight_layout()
    fig.savefig(HERE / "fig_taskgraph.png", dpi=220)
    plt.close(fig)


def pcam():
    """The four PCAM steps applied to ShopPulse, left to right."""
    fig, axes = plt.subplots(1, 4, figsize=(7.4, 2.8))
    titles = ["1. Partitioning", "2. Communication", "3. Agglomeration", "4. Mapping"]
    notes = ["42.4 M tiny tasks,\none per event line\n(domain decomposition)",
             "none while cleaning,\nexchange by key,\ngather of the results",
             "43 blocks of 128 MB,\npartial totals per block,\n48 groups after exchange",
             "12 cores on 3 laptops\ntake tasks from a pool\n(dynamic mapping)"]
    for ax, title, note in zip(axes, titles, notes):
        ax.set_xlim(0, 4)
        ax.set_ylim(0, 5)
        ax.axis("off")
        ax.set_title(title, fontsize=10.5, fontweight="bold")
        ax.text(2, 0.55, note, ha="center", va="center", fontsize=8.3)

    a = axes[0]  # many tiny tasks
    for row in range(6):
        for col in range(8):
            a.add_patch(plt.Rectangle((0.3 + col * 0.43, 1.6 + row * 0.47), 0.32, 0.34,
                                      facecolor=BLUE, edgecolor="black", linewidth=0.4))

    a = axes[1]  # every sender may send to every key: all-to-all exchange
    for i in range(4):
        box(a, 0.2, 1.6 + i * 0.75, 0.7, 0.5, "", BLUE)
    for j in range(3):
        box(a, 3.0, 1.85 + j * 0.95, 0.8, 0.55, "key", GREEN, size=7.5)
    for i in range(4):
        for j in range(3):
            arrow(a, (0.95, 1.85 + i * 0.75), (2.95, 2.12 + j * 0.95), size=6, width=0.5)

    a = axes[2]  # fewer, bigger pieces of work
    for i in range(3):
        box(a, 0.25, 1.6 + i * 1.05, 1.5, 0.85, "block\n128 MB", BLUE, size=7.5)
    for i in range(4):
        box(a, 2.35, 1.6 + i * 0.78, 1.4, 0.6, "group", GREEN, size=7.5)

    a = axes[3]  # 3 laptops x 4 cores, fed from a task pool
    box(a, 0.1, 4.0, 3.8, 0.55, "task pool", GREY, size=8)
    for n in range(3):
        y = 1.55 + n * 0.8
        box(a, 0.1, y, 3.8, 0.65, "", "white")
        a.text(0.35, y + 0.32, f"PC-{3 - n}", fontsize=7.5, va="center")
        for c in range(4):
            box(a, 1.2 + c * 0.68, y + 0.1, 0.55, 0.45, "", ORANGE)
    fig.tight_layout()
    fig.savefig(HERE / "fig_pcam.png", dpi=220)
    plt.close(fig)


if __name__ == "__main__":
    architecture()
    task_graph()
    pcam()
    print("wrote fig_architecture.png, fig_taskgraph.png and fig_pcam.png in", HERE)

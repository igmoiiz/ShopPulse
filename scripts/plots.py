"""Part 2 analysis: medians, speedup tables and charts from results/timings.csv (CLAUDE.md §8, §11).

Writes:
  results/part2_summary.csv            one row per configuration (median of its timed runs)
  results/plots/fig_threads.png        speedup and efficiency vs task threads (+ Amdahl curve)
  results/plots/fig_partitioning.png   session strategies and partition-count sweep
  results/plots/fig_skew.png           run time and task skew for salt K (and AQE)
  results/plots/fig_udf.png            Python UDF vs built-in functions vs threads

A chart is skipped (with a message) while its runs are not in timings.csv yet.
Every number comes from results/timings.csv; nothing is typed in by hand.

Usage:
    python scripts/plots.py
"""
import csv
import statistics
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")  # write files only, no window
import matplotlib.pyplot as plt  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from scripts.metrics import amdahl, efficiency, karp_flatt, speedup  # noqa: E402

TIMINGS = ROOT / "results" / "timings.csv"
SUMMARY = ROOT / "results" / "part2_summary.csv"
PLOTS = ROOT / "results" / "plots"
# The columns that identify one configuration; runs with equal values are repeats.
CONFIG = ["part", "impl", "experiment", "master", "strategy", "partitions", "salt", "aqe", "dataset"]
MEDIANS = ["total_s", "compute_s", "shuffle_wait_s", "shuffle_bytes", "task_skew", "shuffle_skew"]


def threads(master):
    """'local[4]' -> 4."""
    return int(master[master.index("[") + 1:-1])


def summarise(rows, config=CONFIG, medians=MEDIANS):
    """Group runs by configuration; return one dict per configuration with the medians."""
    groups = {}
    for row in rows:
        groups.setdefault(tuple(row[c] for c in config), []).append(row)
    summary = []
    for key, runs in groups.items():
        entry = dict(zip(config, key), runs=len(runs))
        for col in medians:
            values = [float(r[col]) for r in runs if r.get(col, "") != ""]
            entry[col] = round(statistics.median(values), 3) if values else ""
        summary.append(entry)
    return summary


def pick(summary, **match):
    """The configurations whose fields equal every given value (all compared as strings)."""
    return [s for s in summary if all(s[k] == str(v) for k, v in match.items())]


def thread_table(summary, baseline_s):
    """Rows for the thread-scaling table: speedup vs local[1] and vs the baseline, efficiency, Karp-Flatt."""
    runs = sorted(pick(summary, part=2, experiment="main", dataset="subset10"), key=lambda s: threads(s["master"]))
    one = [s for s in runs if threads(s["master"]) == 1]
    if not one:
        return []
    t1 = one[0]["total_s"]
    table = []
    for s in runs:
        p, tp = threads(s["master"]), s["total_s"]
        table.append({"threads": p, "total_s": tp, "speedup_vs_local1": round(speedup(t1, tp), 3),
                      "speedup_vs_baseline": round(speedup(baseline_s, tp), 3) if baseline_s else "",
                      "efficiency": round(efficiency(t1, tp, p), 3),
                      "karp_flatt": round(karp_flatt(speedup(t1, tp), p), 3) if p > 1 else "",
                      "task_skew": s["task_skew"]})
    return table


def plot_threads(table, serial_fraction):
    ps = [r["threads"] for r in table]
    fig, (left, right) = plt.subplots(1, 2, figsize=(9, 3.6))
    left.plot(ps, [r["speedup_vs_local1"] for r in table], "o-", label="measured")
    left.plot(ps, ps, ":", color="grey", label="ideal (S = p)")
    if serial_fraction is not None:
        left.plot(ps, [amdahl(serial_fraction, p) for p in ps], "--",
                  label=f"Amdahl, f = {serial_fraction:.2f}")
    left.set(xlabel="task threads (local[n])", ylabel="speedup vs local[1]", xticks=ps)
    left.legend()
    right.plot(ps, [r["efficiency"] for r in table], "o-")
    right.set(xlabel="task threads (local[n])", ylabel="efficiency S/p", xticks=ps, ylim=(0, 1.1))
    save(fig, "fig_threads.png")


def plot_partitioning(summary):
    strategies = {s["strategy"]: s for s in pick(summary, part=2, master="local[4]", partitions=48)
                  if s["experiment"] in ("main", "partitioning")}
    sweep = sorted((int(s["partitions"]), s) for s in pick(summary, part=2, master="local[4]", strategy="hash")
                   if s["experiment"] in ("main", "partitioning"))
    if len(strategies) < 2 and len(sweep) < 2:
        return print("skip fig_partitioning.png: runs not measured yet")
    fig, (left, right) = plt.subplots(1, 2, figsize=(9, 3.6))
    names = [n for n in ("none", "hash", "range") if n in strategies]
    left.bar(names, [strategies[n]["total_s"] for n in names])
    left.set(xlabel="session partitioning (48 partitions)", ylabel="median run time (s)")
    right.plot([p for p, _ in sweep], [s["total_s"] for _, s in sweep], "o-", label="run time")
    right.set(xscale="log", xlabel="spark.sql.shuffle.partitions", ylabel="median run time (s)")
    save(fig, "fig_partitioning.png")


def plot_skew(summary):
    runs = sorted(pick(summary, part=2, experiment="skew"), key=lambda s: (s["aqe"] == "1", int(s["salt"])))
    if not runs:
        return print("skip fig_skew.png: runs not measured yet")
    labels = [f"K={s['salt']}" + (" +AQE" if s["aqe"] == "1" else "") for s in runs]
    fig, (left, right) = plt.subplots(1, 2, figsize=(9, 3.6))
    left.bar(labels, [s["total_s"] for s in runs])
    left.set(ylabel="median run time (s)")
    right.bar(labels, [s["shuffle_skew"] or 0 for s in runs], color="tab:orange")
    right.set(ylabel="max / median task time (join stage)")
    save(fig, "fig_skew.png")


def plot_udf(summary):
    fig, ax = plt.subplots(figsize=(5, 3.6))
    drawn = False
    for variant in ("builtin", "udf"):
        runs = sorted(pick(summary, part=2, experiment="udf", strategy=variant), key=lambda s: threads(s["master"]))
        if runs:
            ax.plot([threads(s["master"]) for s in runs], [s["total_s"] for s in runs], "o-",
                    label="built-in functions" if variant == "builtin" else "Python UDFs")
            drawn = True
    if not drawn:
        plt.close(fig)
        return print("skip fig_udf.png: runs not measured yet")
    ax.set(xlabel="task threads (local[n])", ylabel="median run time (s)", xticks=[1, 2, 4, 8])
    ax.legend()
    save(fig, "fig_udf.png")


def save(fig, name):
    PLOTS.mkdir(parents=True, exist_ok=True)
    fig.tight_layout()
    fig.savefig(PLOTS / name, dpi=200)
    plt.close(fig)
    print("wrote", PLOTS / name)


def write_csv(rows, path):
    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    print("wrote", path)


def main():
    with open(TIMINGS, newline="", encoding="utf-8") as f:
        summary = summarise(list(csv.DictReader(f)))
    part2 = [s for s in summary if s["part"] == "2"]
    if not part2:
        return print("no Part 2 runs in results/timings.csv yet: run bash scripts/run_part2.sh")
    write_csv(part2, SUMMARY)

    baseline = pick(summary, impl="baseline", dataset="subset10")
    table = thread_table(summary, baseline[0]["total_s"] if baseline else None)
    if table:
        write_csv(table, ROOT / "results" / "part2_threads.csv")
        # Serial fraction from the local[1] run: time not spent inside tasks (driver, setup, collect).
        one = pick(summary, part=2, experiment="main", dataset="subset10", master="local[1]")[0]
        f = (one["total_s"] - one["compute_s"]) / one["total_s"] if one["compute_s"] != "" else None
        plot_threads(table, f)
    else:
        print("skip fig_threads.png: runs not measured yet")
    plot_partitioning(summary)
    plot_skew(summary)
    plot_udf(summary)


if __name__ == "__main__":
    main()

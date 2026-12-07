"""Part 1 performance prediction from the measured profiling runs (CLAUDE.md §11).

Reads medians from results/timings.csv and writes:
  report/part1/predictions.csv   predicted run times and speedups
  report/part1/fig_profile.png   where the time goes (baseline vs Spark local[1])
  report/part1/fig_prediction.png predicted speedup vs threads and vs nodes

Every input number comes from results/timings.csv. The only assumed values are the
cluster ones in ASSUMED below; they are labelled as assumptions in the report and must
be measured in Part 3.

Usage:
    python report/part1/predict.py
"""
import csv
import json
import statistics
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from scripts.metrics import amdahl, gustafson, karp_flatt, shuffle_time  # noqa: E402

HERE = Path(__file__).parent
plt.rcParams["font.family"] = "Times New Roman"

# Assumptions (NOT measurements). Cores per laptop and LAN bandwidth are measured in Part 3.
ASSUMED = {
    "cores_per_node": 4,  # physical cores per laptop, same as dev-pc
    "bandwidth_MBps": {"Wi-Fi hotspot (~100 Mb/s)": 12.5, "5 GHz router (~300 Mb/s)": 37.5,
                       "Gigabit Ethernet": 110.0},
    "scale_full": 10,  # 2019-Oct.csv has 10x the rows of the 10% subset (measured row counts)
}


def medians(impl, dataset, master=""):
    """Median of every numeric column over the matching Part 1 rows of timings.csv.

    Only part 1 rows: later parts append runs with the same settings to the same file.
    """
    with open(ROOT / "results" / "timings.csv", encoding="utf-8") as f:
        rows = [r for r in csv.DictReader(f)
                if r["part"] == "1" and r["impl"] == impl and r["dataset"] == dataset and r["master"] == master]
    if not rows:
        sys.exit(f"no rows for {impl} {dataset} {master}")
    result = {"runs": len(rows)}
    for column in rows[0]:
        try:
            result[column] = statistics.median(float(r[column]) for r in rows)
        except ValueError:  # empty or text column (run_id, master, ...)
            pass
    return result


def main():
    base = medians("baseline", "subset10")
    parse = medians("baseline-parse", "subset10")
    s1 = medians("spark", "subset10", "local[1]")
    s2 = medians("spark", "subset10", "local[2]")
    full = medians("baseline", "oct")

    # --- Serial fraction estimates -------------------------------------------------
    # (a) Profile: with one core, time outside tasks (planning, scheduling, collect, write)
    #     cannot be parallelised.  serial = total - sum of task run times.
    serial_s = s1["total_s"] - s1["compute_s"]
    f_profile = serial_s / s1["total_s"]
    # (b) Karp-Flatt from the pilot local[2] run.
    s_pilot = s1["total_s"] / s2["total_s"]
    f_kf = karp_flatt(s_pilot, 2)

    # (c) Contention: the sum of task times grows when tasks run side by side
    #     (memory bandwidth, caches, garbage collection). Measured ratio at 2 threads.
    k_task = s2["compute_s"] / s1["compute_s"]

    # --- Full file (Gustafson view): serial part fixed, task work grows with data ------
    scale = ASSUMED["scale_full"]
    work_full = scale * s1["compute_s"]  # one-core task work for the whole month
    t1_full = serial_s + work_full
    f_full = serial_s / t1_full
    shuffle_full = scale * s1["shuffle_bytes"]

    # Model: T(p) = serial + work * k / p  (k = 1 on one core, k_task with more threads;
    # k_task measured at 2 threads is assumed to hold at 4 -- checked in Part 2).
    def node_time(work, p):
        return serial_s + work * (k_task if p > 1 else 1) / p

    rows = []
    for p in (1, 2, 4, 8):
        p_eff = min(p, ASSUMED["cores_per_node"])  # 8 threads on 4 physical cores
        t = node_time(s1["compute_s"], p_eff)
        rows.append({"scenario": "single node, subset10", "nodes": 1, "cores": p, "bandwidth_MBps": "",
                     "predicted_s": t, "speedup": s1["total_s"] / t, "shuffle_share": "", "weak_eff": ""})

    # Cluster, full file: T(N) = serial + work * k / (N * c) + shuffle over the network.
    c = ASSUMED["cores_per_node"]
    one_node = node_time(work_full, c)
    for name, mbps in ASSUMED["bandwidth_MBps"].items():
        # weak scaling: N/3 of the month on N nodes
        weak_1 = node_time(work_full / 3, c)
        for n in (1, 2, 3):
            comm = shuffle_time(shuffle_full, n, mbps * 1e6)
            t = node_time(work_full, n * c) + comm
            weak_n = node_time(work_full * n / 3, n * c) + shuffle_time(shuffle_full * n / 3, n, mbps * 1e6)
            rows.append({"scenario": f"cluster, full file, {name}", "nodes": n, "cores": n * c,
                         "bandwidth_MBps": mbps, "predicted_s": t, "speedup": one_node / t,
                         "shuffle_share": comm / t, "weak_eff": weak_1 / weak_n})

    with open(HERE / "predictions.csv", "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        for r in rows:
            writer.writerow({key: round(v, 3) if isinstance(v, float) else v for key, v in r.items()})

    summary = {
        "baseline_subset_s": base["total_s"], "baseline_parse_s": parse["read_clean_s"],
        "baseline_pass_s": base["analyses_s"], "baseline_write_s": base["write_s"],
        "baseline_subset_peak_mb": base.get("peak_mem_mb"),
        "spark1_total_s": s1["total_s"], "spark1_compute_s": s1["compute_s"],
        "spark1_read_clean_s": s1["read_clean_s"], "spark1_analyses_s": s1["analyses_s"],
        "spark1_write_s": s1["write_s"], "spark1_shuffle_MB": s1["shuffle_bytes"] / 1e6,
        "spark2_total_s": s2["total_s"], "pilot_speedup_2": s_pilot,
        "serial_s": serial_s, "f_profile": f_profile, "f_karp_flatt": f_kf, "k_task": k_task,
        "spark2_compute_s": s2["compute_s"],
        "t1_full_pred_s": t1_full, "f_full": f_full, "shuffle_full_MB": shuffle_full / 1e6,
        "baseline_full_s": full["total_s"], "baseline_full_peak_mb": full.get("peak_mem_mb"),
        "gustafson_3": gustafson(f_full, 3), "amdahl_full_12": amdahl(f_full, 12),
        "runs": {"baseline": base["runs"], "parse": parse["runs"], "s1": s1["runs"], "s2": s2["runs"], "full": full["runs"]},
    }
    # The report generator reads this file, so no number is typed into the report by hand.
    with open(HERE / "numbers.json", "w", encoding="utf-8") as f:
        json.dump({"summary": summary, "predictions": rows, "assumed": ASSUMED}, f, indent=1)

    for key, value in summary.items():
        print(f"{key:24s} {round(value, 4) if isinstance(value, float) else value}")
    for r in rows:
        print(f"{r['scenario']:48s} N={r['nodes']} cores={r['cores']:2d} "
              f"T={r['predicted_s']:8.1f}s  S={r['speedup']:.2f}")

    draw_profile(base, parse, s1, serial_s)
    draw_prediction(f_profile, s_pilot, rows)


def draw_profile(base, parse, s1, serial_s):
    """Stacked bars: where the time goes on the 10% subset (medians)."""
    fig, ax = plt.subplots(figsize=(6.4, 2.2))
    parse_s = parse["read_clean_s"]
    bars = [
        ("Baseline (1 core)", [("read + parse", parse_s, "#9dc3e6"),
                               ("aggregate", base["analyses_s"] - parse_s, "#a9d18e"),
                               ("write", base["write_s"], "#f4b183")]),
        ("Spark local[1]", [("tasks (parallelisable)", s1["compute_s"], "#a9d18e"),
                            ("serial (driver)", serial_s, "#f4b183")]),
    ]
    for y, (label, parts) in enumerate(bars):
        left = 0
        for name, value, color in parts:
            ax.barh(y, value, left=left, color=color, edgecolor="black", linewidth=0.6)
            if value > 15:  # label inside the bar
                ax.text(left + value / 2, y, f"{name}\n{value:.1f} s", ha="center", va="center", fontsize=9)
            elif name != "write":  # small segment: label to the right of the bar
                ax.text(left + value + 1, y, f"{name}\n{value:.1f} s", ha="left", va="center", fontsize=9)
            left += value
    ax.set_yticks([0, 1], [b[0] for b in bars])
    ax.invert_yaxis()
    ax.set_xlabel("seconds (median of 5 runs, 10% subset = 4.24 M rows)")
    ax.set_xlim(0, 110)
    fig.tight_layout()
    fig.savefig(HERE / "fig_profile.png", dpi=200)
    plt.close(fig)


def draw_prediction(f_profile, s_pilot, rows):
    fig, (left, right) = plt.subplots(1, 2, figsize=(6.4, 2.25))
    threads = [1, 2, 4, 8]
    left.plot(threads, threads, "k:", label="ideal")
    left.plot(threads, [amdahl(f_profile, min(p, 4)) for p in threads], "o-", label=f"Amdahl, f = {f_profile:.2f}")
    left.plot(threads, [r["speedup"] for r in rows if r["scenario"].startswith("single")], "s--",
              label="model with task slowdown")
    left.plot([2], [s_pilot], "r*", markersize=11, label="measured trial, 2 threads")
    left.set_xlabel("threads (4 physical cores)", fontsize=11)
    left.set_ylabel("speedup vs 1 thread", fontsize=11)
    left.set_title("(a) one computer, 10% of the data", fontsize=12)
    left.set_xticks(threads)
    left.legend(fontsize=8)

    nodes = [1, 2, 3]
    right.plot(nodes, nodes, "k:", label="ideal")
    for name in ASSUMED["bandwidth_MBps"]:
        points = [r["speedup"] for r in rows if r["scenario"].endswith(name)]
        right.plot(nodes, points, "o-", label=name)
    right.set_xlabel("laptops (4 cores each, assumed)", fontsize=11)
    right.set_ylabel("speedup vs 1 laptop", fontsize=11)
    right.set_title("(b) cluster, full month", fontsize=12)
    right.set_xticks(nodes)
    right.legend(fontsize=8)
    fig.tight_layout()
    fig.savefig(HERE / "fig_prediction.png", dpi=200)
    plt.close(fig)


if __name__ == "__main__":
    main()

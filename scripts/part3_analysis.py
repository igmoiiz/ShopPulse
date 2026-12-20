"""Part 3 analysis: cluster scaling, compute vs shuffle and fault-tolerance numbers (CLAUDE.md §8.6, §10.3, §11).

Reads the Part 3 rows of results/timings.csv (written by scripts/run_part3.sh) and writes:
  results/part3_summary.csv    one row per configuration (median of its timed runs)
  results/part3_scaling.csv    strong and weak scaling: speedup, efficiency, Karp-Flatt, shuffle share
  results/part3_laws.csv       Amdahl, Gustafson and Karp-Flatt next to the measured speedups
  results/part3_targets.json   the Part 1 targets T2-T5, T7, T8 as measured (missing ones are left out)
  results/plots/fig_scaling.png   strong-scaling speedup and weak-scaling run time vs nodes
  results/plots/fig_cluster.png   task time split (compute vs shuffle) and run time with/without a failure

Definitions (fixed before the runs, so the numbers cannot be chosen afterwards):
  T2 strong speedup  = T(full file, 1 node) / T(full file, 3 nodes)
  T3 3-node time     = T(full file, 3 nodes)
  T4 weak efficiency = T(1/3 of the file, 1 node) / T(whole file, 3 nodes)
  T5 shuffle share   = (shuffle fetch wait + shuffle write) / summed task time, at 3 nodes.
                       All three are summed over tasks, so this is a share of task time, not of wall time.
  T7 failure runs    = how many failure runs produced output IDENTICAL to the baseline (compare_ok = 1)
  T8 recovery        = (T with a worker killed - T without) / T without, at 3 nodes, full file

Usage:
    python scripts/part3_analysis.py
"""
import csv
import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")  # write files only, no window
import matplotlib.pyplot as plt  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from scripts.metrics import amdahl, efficiency, gustafson, karp_flatt, shuffle_time, speedup  # noqa: E402
from scripts.plots import save, summarise, write_csv  # noqa: E402

RESULTS = ROOT / "results"
# Cluster runs share one master URL, so nodes and failure are part of what makes a configuration.
CONFIG = ["part", "impl", "dataset", "nodes", "failure"]
MEDIANS = ["total_s", "read_clean_s", "analyses_s", "compute_s", "shuffle_wait_s", "shuffle_write_s", "shuffle_bytes", "task_skew", "shuffle_skew"]
NODES = [1, 2, 3]
CORES = 4  # task threads per machine


def load(path):
    """Part 3 rows of a timings CSV."""
    with open(path, newline="", encoding="utf-8") as f:
        return [row for row in csv.DictReader(f) if row["part"] == "3"]


def one(summary, **match):
    """The single configuration matching every given field, or None."""
    found = [s for s in summary if all(s[k] == str(v) for k, v in match.items())]
    return found[0] if found else None


def shuffle_share(s):
    """Share of summed task time spent waiting for or writing shuffle data."""
    if not s or "" in (s["compute_s"], s["shuffle_wait_s"], s["shuffle_write_s"]) or not s["compute_s"]:
        return ""
    return round((s["shuffle_wait_s"] + s["shuffle_write_s"]) / s["compute_s"], 3)


def scaling_table(summary):
    """Strong scaling (full file on 1-3 nodes) and weak scaling (n/3 of the file on n nodes)."""
    table = []
    strong = {n: one(summary, impl="spark", dataset="oct", nodes=n, failure=0) for n in NODES}
    weak = {n: one(summary, impl="spark", dataset=f"oct_{n}of3", nodes=n, failure=0) for n in NODES}
    base = one(summary, impl="baseline", dataset="oct")
    for n in NODES:
        s, t1 = strong[n], strong[1]
        if s:
            row = {"kind": "strong", "nodes": n, "total_s": s["total_s"],
                   "speedup_vs_1node": round(speedup(t1["total_s"], s["total_s"]), 3) if t1 else "",
                   "efficiency": round(efficiency(t1["total_s"], s["total_s"], n), 3) if t1 else "",
                   "karp_flatt": round(karp_flatt(speedup(t1["total_s"], s["total_s"]), n), 3) if t1 and n > 1 else "",
                   "speedup_vs_baseline": round(speedup(base["total_s"], s["total_s"]), 3) if base else "",
                   "shuffle_share": shuffle_share(s), "shuffle_mb": round(s["shuffle_bytes"] / 1e6, 1)
                   if s["shuffle_bytes"] != "" else "",
                   # Reading and cleaning needs no network, the analyses do: shown separately to find the limit.
                   "read_clean_s": s["read_clean_s"], "analyses_s": s["analyses_s"]}
            table.append(row)
    for n in NODES:
        s, w1 = weak[n], weak[1]
        if s:
            table.append({"kind": "weak", "nodes": n, "total_s": s["total_s"], "speedup_vs_1node": "",
                          "efficiency": round(w1["total_s"] / s["total_s"], 3) if w1 else "",
                          "karp_flatt": "", "speedup_vs_baseline": "", "shuffle_share": shuffle_share(s),
                          "shuffle_mb": round(s["shuffle_bytes"] / 1e6, 1) if s["shuffle_bytes"] != "" else "",
                          "read_clean_s": s["read_clean_s"], "analyses_s": s["analyses_s"]})
    return table


def serial_seconds(s):
    """Time of a one-machine run in which the cores do no task work: run time - task time / cores."""
    return s["total_s"] - s["compute_s"] / CORES


def laws_table(summary, bandwidths_mbps):
    """What the speedup laws allow and what was measured, with one machine as the unit (N = 1).

    Amdahl uses the serial fraction f of the full file on one machine, Gustafson the one of 1/3 of the file.
    The network version adds T_comm / T(1) to Amdahl's denominator, for the slowest and fastest measured link.
    """
    s1 = one(summary, impl="spark", dataset="oct", nodes=1, failure=0)
    w1 = one(summary, impl="spark", dataset="oct_1of3", nodes=1, failure=0)
    if not s1 or not w1:
        return []
    f_strong = serial_seconds(s1) / s1["total_s"]
    f_weak = serial_seconds(w1) / w1["total_s"]
    table = []
    for n in NODES:
        s = one(summary, impl="spark", dataset="oct", nodes=n, failure=0)
        w = one(summary, impl="spark", dataset=f"oct_{n}of3", nodes=n, failure=0)
        if not s or not w:
            continue
        row = {"nodes": n, "serial_s_full": round(serial_seconds(s1), 1), "serial_s_third": round(serial_seconds(w1), 1),
               "f_strong": round(f_strong, 4), "f_weak": round(f_weak, 4),
               "amdahl": round(amdahl(f_strong, n), 3), "amdahl_net_slow": "", "amdahl_net_fast": "",
               "measured_strong": round(speedup(s1["total_s"], s["total_s"]), 3),
               "gustafson": round(gustafson(f_weak, n), 3),
               "measured_scaled": round(n * w1["total_s"] / w["total_s"], 3),
               "karp_flatt": round(karp_flatt(speedup(s1["total_s"], s["total_s"]), n), 3) if n > 1 else ""}
        if bandwidths_mbps:
            for name, mbps in (("amdahl_net_slow", min(bandwidths_mbps)), ("amdahl_net_fast", max(bandwidths_mbps))):
                comm = shuffle_time(s["shuffle_bytes"], n, mbps * 1e6)
                row[name] = round(1 / (1 / amdahl(f_strong, n) + comm / s1["total_s"]), 3)
        table.append(row)
    return table


def targets(summary, rows):
    """Measured values for the Part 1 targets; a target whose runs are missing is left out."""
    out = {}
    base = one(summary, impl="baseline", dataset="oct")
    s1, s3 = (one(summary, impl="spark", dataset="oct", nodes=n, failure=0) for n in (1, 3))
    w1, w3 = (one(summary, impl="spark", dataset=f"oct_{n}of3", nodes=n, failure=0) for n in (1, 3))
    fail = one(summary, impl="spark", dataset="oct", nodes=3, failure=1)
    if base:
        out["baseline_s"] = base["total_s"]
    if s1 and s3:
        out["T2_strong_speedup"] = round(s1["total_s"] / s3["total_s"], 3)
    if s3:
        out["T3_three_node_s"] = s3["total_s"]
        out["T5_shuffle_share"] = shuffle_share(s3)
    if base and s3:
        out["speedup_3node_vs_baseline"] = round(base["total_s"] / s3["total_s"], 3)
    if w1 and w3:
        out["T4_weak_efficiency"] = round(w1["total_s"] / w3["total_s"], 3)
    fail_runs = [r for r in rows if r["impl"] == "spark" and r["failure"] == "1"]
    if fail_runs:
        out["T7_identical_runs"] = sum(r["compare_ok"] == "1" for r in fail_runs)
        out["T7_failure_runs"] = len(fail_runs)
    if fail and s3:
        out["T8_recovery_s"] = round(fail["total_s"] - s3["total_s"], 3)
        out["T8_recovery_share"] = round((fail["total_s"] - s3["total_s"]) / s3["total_s"], 3)
    return out


def plot_scaling(table, laws=()):
    strong = [r for r in table if r["kind"] == "strong" and r["speedup_vs_1node"] != ""]
    weak = [r for r in table if r["kind"] == "weak"]
    if len(strong) < 2 and len(weak) < 2:
        return print("skip fig_scaling.png: cluster runs not measured yet")
    fig, (left, right) = plt.subplots(1, 2, figsize=(9, 3.4))
    left.plot([r["nodes"] for r in strong], [r["speedup_vs_1node"] for r in strong], "o-", label="measured")
    left.plot(NODES, NODES, ":", color="grey", label="ideal (S = nodes)")
    if laws:
        left.plot([r["nodes"] for r in laws], [r["amdahl"] for r in laws], "--", color="tab:green", label="Amdahl's law")
    left.set(xlabel="worker nodes (4 cores each)", ylabel="speedup vs 1 node", xticks=NODES)
    left.legend()
    right.plot([r["nodes"] for r in weak], [r["total_s"] for r in weak], "o-", label="measured")
    if weak:
        right.axhline(weak[0]["total_s"], ls=":", color="grey", label="ideal (constant)")
    right.set(xlabel="worker nodes (n/3 of the file on n nodes)", ylabel="median run time (s)", xticks=NODES,
              ylim=(0, None))
    right.legend()
    save(fig, "fig_scaling.png")


def plot_cluster(summary):
    strong = [(n, one(summary, impl="spark", dataset="oct", nodes=n, failure=0)) for n in NODES]
    strong = [(n, s) for n, s in strong if s and s["compute_s"] != "" and s["shuffle_wait_s"] != ""]
    s3 = one(summary, impl="spark", dataset="oct", nodes=3, failure=0)
    fail = one(summary, impl="spark", dataset="oct", nodes=3, failure=1)
    if not strong and not fail:
        return print("skip fig_cluster.png: cluster runs not measured yet")
    fig, (left, right) = plt.subplots(1, 2, figsize=(9, 3.4))
    labels = [f"{n} node{'s' if n > 1 else ''}" for n, _ in strong]
    shuffle = [s["shuffle_wait_s"] + (s["shuffle_write_s"] or 0) for _, s in strong]
    compute = [s["compute_s"] - sh for (_, s), sh in zip(strong, shuffle)]
    left.bar(labels, compute, label="computing")
    left.bar(labels, shuffle, bottom=compute, label="shuffle wait + write")
    # Task run time already includes the shuffle wait and write, so computing = run time - shuffle.
    left.set(ylabel="summed task time (s)", ylim=(0, 1.35 * max([c + s for c, s in zip(compute, shuffle)], default=1)))
    left.legend(loc="upper right")
    bars = [("no failure", s3), ("pc2 killed", fail)]
    bars = [(name, s) for name, s in bars if s]
    right.bar([name for name, _ in bars], [s["total_s"] for _, s in bars], color=["tab:blue", "tab:red"][:len(bars)])
    right.set(ylabel="median run time, 3 nodes (s)")
    save(fig, "fig_cluster.png")


def main():
    rows = load(RESULTS / "timings.csv")
    if not rows:
        return print("no Part 3 runs in results/timings.csv yet: run bash scripts/run_part3.sh")
    summary = summarise(rows, CONFIG, MEDIANS)
    write_csv(summary, RESULTS / "part3_summary.csv")
    table = scaling_table(summary)
    if table:
        write_csv(table, RESULTS / "part3_scaling.csv")
    with open(RESULTS / "part3_targets.json", "w", encoding="utf-8", newline="\n") as f:
        json.dump(targets(summary, rows), f, indent=1)
    print("wrote", RESULTS / "part3_targets.json")
    with_network = RESULTS / "network.csv"
    links = list(csv.DictReader(open(with_network, encoding="utf-8"))) if with_network.exists() else []
    laws = laws_table(summary, [float(r["bandwidth_MBps"]) for r in links])
    if laws:
        write_csv(laws, RESULTS / "part3_laws.csv")
    plot_scaling(table, laws)
    plot_cluster(summary)


if __name__ == "__main__":
    main()

"""scripts/part3_analysis.py on made-up timing rows (never written to results/)."""
from scripts.part3_analysis import CONFIG, MEDIANS, laws_table, scaling_table, targets
from scripts.plots import summarise


def run(impl, dataset, nodes, total, failure=0, compute=400.0, wait=40.0, write=20.0, ok=""):
    """One timings.csv row with only the columns the analysis reads."""
    return {"part": "3", "impl": impl, "dataset": dataset, "nodes": str(nodes), "failure": str(failure),
            "total_s": str(total), "compute_s": str(compute), "shuffle_wait_s": str(wait),
            "shuffle_write_s": str(write), "shuffle_bytes": "2000000000", "task_skew": "", "shuffle_skew": "",
            "compare_ok": ok}


ROWS = (
    [run("baseline", "oct", 1, t, compute="", wait="", write="") for t in (370, 373, 380)]
    + [run("spark", "oct", 1, t) for t in (300, 310, 320)]       # median 310
    + [run("spark", "oct", 3, t) for t in (120, 124, 130)]       # median 124
    + [run("spark", "oct_1of3", 1, 100), run("spark", "oct_3of3", 3, 125)]
    + [run("spark", "oct", 3, t, failure=1, ok="1") for t in (150, 155, 160)]  # median 155
)


def test_scaling_and_targets():
    summary = summarise(ROWS, CONFIG, MEDIANS)
    strong3 = [r for r in scaling_table(summary) if r["kind"] == "strong" and r["nodes"] == 3][0]
    assert strong3["speedup_vs_1node"] == 2.5          # 310 / 124
    assert strong3["shuffle_share"] == 0.15            # (40 + 20) / 400
    t = targets(summary, ROWS)
    assert t["baseline_s"] == 373
    assert t["T2_strong_speedup"] == 2.5
    assert t["T3_three_node_s"] == 124
    assert t["T4_weak_efficiency"] == 0.8              # 100 / 125
    assert (t["T7_identical_runs"], t["T7_failure_runs"]) == (3, 3)
    assert t["T8_recovery_share"] == 0.25              # (155 - 124) / 124


def test_missing_runs_are_left_out():
    rows = [run("spark", "oct", 1, 300)]
    t = targets(summarise(rows, CONFIG, MEDIANS), rows)
    assert "T2_strong_speedup" not in t and "T8_recovery_share" not in t


def test_speedup_laws():
    rows = [run("spark", "oct", 1, 200, compute=720), run("spark", "oct", 3, 100),        # 200 - 720/4 = 20 s serial
            run("spark", "oct_1of3", 1, 100, compute=320), run("spark", "oct_3of3", 3, 150)]  # 100 - 320/4 = 20 s serial
    three = laws_table(summarise(rows, CONFIG, MEDIANS), [10.0, 20.0])[-1]
    assert (three["f_strong"], three["f_weak"]) == (0.1, 0.2)
    assert three["amdahl"] == 2.5                      # 1 / (0.1 + 0.9 / 3)
    assert three["gustafson"] == 2.6                   # 3 - 0.2 * 2
    assert three["measured_strong"] == 2.0             # 200 / 100
    assert three["measured_scaled"] == 2.0             # 3 * 100 / 150
    assert three["karp_flatt"] == 0.25                 # (1/2 - 1/3) / (1 - 1/3)
    # 2 GB shuffled, 2/3 of it crosses the network: 133.3 s at 10 MB/s = 0.667 of the 200 s run
    assert three["amdahl_net_slow"] == round(1 / (0.4 + 2000 * 2 / 3 / 10 / 200), 3)

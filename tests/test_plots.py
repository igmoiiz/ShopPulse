"""scripts/plots.py: medians per configuration and the thread-scaling table."""
from scripts.plots import pick, summarise, thread_table


def run(master, total, compute="", experiment="main", **extra):
    row = {"part": "2", "impl": "spark", "experiment": experiment, "master": master, "strategy": "hash",
           "partitions": "48", "salt": "", "aqe": "0", "dataset": "subset10", "total_s": str(total),
           "compute_s": str(compute), "shuffle_wait_s": "", "shuffle_bytes": "", "task_skew": "1.5", "shuffle_skew": ""}
    row.update(extra)
    return row


def test_summarise_takes_median_of_repeats():
    rows = [run("local[1]", t) for t in (10, 30, 20)] + [run("local[2]", 8)]
    summary = summarise(rows)
    assert len(summary) == 2
    one = pick(summary, master="local[1]")[0]
    assert one["total_s"] == 20 and one["runs"] == 3
    assert one["compute_s"] == ""  # no values -> empty, not an error


def test_thread_table():
    summary = summarise([run("local[1]", 100), run("local[2]", 50), run("local[4]", 40)])
    table = thread_table(summary, baseline_s=60)
    assert [r["threads"] for r in table] == [1, 2, 4]
    assert table[1]["speedup_vs_local1"] == 2.0 and table[1]["efficiency"] == 1.0
    assert table[1]["karp_flatt"] == 0.0           # perfect scaling: no serial fraction
    assert table[2]["speedup_vs_baseline"] == 1.5  # 60 s / 40 s
    assert table[0]["karp_flatt"] == ""            # undefined for p = 1


def test_thread_table_needs_local1():
    assert thread_table(summarise([run("local[2]", 50)]), baseline_s=60) == []

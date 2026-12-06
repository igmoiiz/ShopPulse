"""Small checks for the helper scripts."""
import argparse

from scripts import run_bench
from scripts.duplicate_rate import count_duplicates
from scripts.make_sample import write_every_nth


def test_every_nth_keeps_header_and_every_third_row(tmp_path):
    src, dst = tmp_path / "in.csv", tmp_path / "out.csv"
    src.write_bytes(b"h\n0\n1\n2\n3\n4\n5\n6\n")

    assert write_every_nth(src, dst, every=3) == (3, 7)
    assert dst.read_bytes() == b"h\n0\n3\n6\n"


def test_duplicates_counted_only_after_first_occurrence(tmp_path):
    src = tmp_path / "in.csv"
    src.write_bytes(b"h\na\na\nb\na\nc\n")

    assert count_duplicates(src, rows=4) == (4, 2)  # a, a, b, a -> two repeats of a


def test_skip_done_counts_only_the_same_configuration(tmp_path, monkeypatch):
    timings = tmp_path / "timings.csv"
    rows = ["part,impl,experiment,master,dataset,strategy,partitions,aqe,salt,nodes,failure"]
    rows += ["2,spark,skew,local[4],subset10,hash,48,0,4,1,0"] * 5 + ["2,spark,skew,local[4],subset10,hash,48,0,16,1,0"] * 2
    timings.write_text("\n".join(rows) + "\n")
    monkeypatch.setattr(run_bench, "TIMINGS", timings)

    def args(salt):
        return argparse.Namespace(impl="spark", part=2, experiment="skew", master="local[4]", dataset="subset10",
                                  strategy="hash", partitions=48, aqe=False, salt=salt, repeats=5,
                                  nodes=1, kill=None)

    assert run_bench.already_measured(args(4))        # 5 of 5 runs saved
    assert not run_bench.already_measured(args(16))   # only 2 of 5: run again
    assert not run_bench.already_measured(args(1))    # never measured

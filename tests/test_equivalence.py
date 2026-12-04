"""Baseline and Spark must produce byte-identical outputs on the 1% sample (CLAUDE.md §7.2).

Needs data/sample.csv (scripts/make_sample.py) and PySpark; skipped otherwise.
"""
from pathlib import Path

import pytest

from baseline.baseline import run as run_baseline
from scripts.compare import compare_dirs

SAMPLE = Path(__file__).parent.parent / "data" / "sample.csv"


@pytest.mark.skipif(not SAMPLE.exists(), reason="data/sample.csv not found; run scripts/make_sample.py")
def test_baseline_equals_spark_on_sample(tmp_path):
    pytest.importorskip("pyspark")
    from jobs.common import build_spark
    from jobs.shoppulse import run as run_spark

    run_baseline([SAMPLE], tmp_path / "baseline")

    spark = build_spark("ShopPulse-equivalence", master="local[2]", shuffle_partitions=8)
    try:
        run_spark(spark, [SAMPLE], tmp_path / "spark", partitions=8)
    finally:
        spark.stop()

    assert compare_dirs(tmp_path / "baseline", tmp_path / "spark") == []


def test_compare_reports_first_differing_line(tmp_path):
    a, b = tmp_path / "a", tmp_path / "b"
    a.mkdir()
    b.mkdir()
    (a / "x.csv").write_bytes(b"h\n1\n2\n")
    (b / "x.csv").write_bytes(b"h\n1\n3\n")
    (a / "only_a.csv").write_bytes(b"h\n")

    problems = compare_dirs(a, b)
    assert problems[0] == f"only_a.csv: only in {a}"
    assert problems[1].startswith("x.csv: line 3 differs")

    (b / "x.csv").write_bytes(b"h\n1\n2\n")
    (a / "only_a.csv").unlink()
    assert compare_dirs(a, b) == []

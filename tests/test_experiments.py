"""Part 2 experiments must give correct, identical answers in every variant (tiny.csv, local[2])."""
from pathlib import Path

import pytest

pytest.importorskip("pyspark")

from pyspark.sql import functions as F  # noqa: E402

import config  # noqa: E402
from jobs.common import build_spark, read_events  # noqa: E402
from jobs.experiments.race_demo import spark_demo, thread_demo  # noqa: E402
from jobs.experiments.skew_salting import product_category_share  # noqa: E402
from jobs.experiments.udf_vs_builtin import clean_columns  # noqa: E402

TINY = str(Path(__file__).parent / "data" / "tiny.csv")


@pytest.fixture(scope="module")
def spark():
    session = build_spark("ShopPulse-test-experiments", master="local[2]", shuffle_partitions=4)
    session.conf.set("spark.sql.autoBroadcastJoinThreshold", "-1")
    yield session
    session.stop()


def test_salting_does_not_change_the_answer(spark):
    clean = read_events(spark, [TINY]).where("ok").drop("ok")
    plain = sorted(tuple(r) for r in product_category_share(clean, salt=1).collect())
    for k in (2, 4, 16):
        assert sorted(tuple(r) for r in product_category_share(clean, salt=k).collect()) == plain
    # Product 200 has 5 events (2 views, 2 carts, 1 purchase); its category ("unknown") has 6.
    assert (200, 5, 6) in plain


def test_udf_and_builtin_clean_the_same(spark):
    lines = spark.read.text(TINY).where(F.col("value") != config.HEADER)

    def sums(variant):
        return sorted(tuple(r) for r in clean_columns(lines, variant).groupBy("hour").agg(
            F.count("*"), F.sum("price_cents"), F.sum("ts")).collect())

    assert sums("udf") == sums("builtin")


def test_race_demo(spark):
    spark_result = spark_demo(spark, [TINY])
    assert spark_result["driver_variable"] == 0          # the bug: driver never sees task updates
    assert spark_result["accumulator"] == spark_result["dataframe_count"] == 4  # the fix

    threads = thread_demo(threads=4, increments=2000)
    assert threads["with_lock"] == threads["expected"]  # the lock removes lost updates

"""Performance problem: Python UDFs vs Spark built-in functions (CLAUDE.md §8.4).

The same cleaning step (price -> integer cents, hour, epoch seconds) is computed two ways:
  builtin - Spark functions that run inside the JVM (what the main job uses)
  udf     - ordinary Python functions wrapped as UDFs: every row is sent from the JVM to a
            separate Python worker process and the result is sent back (row serialisation).
Both variants compute the same integer sums, which are written out and must be identical.

Usage:
    spark-submit --master "local[4]" jobs/experiments/udf_vs_builtin.py --input data/sample.csv \\
        --out out/udf --variant udf
"""
import argparse
import calendar
import json
import sys
import time
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from pyspark.sql import functions as F  # noqa: E402
from pyspark.sql.types import LongType, StringType  # noqa: E402

import config  # noqa: E402
from jobs.common import build_spark, stage_metrics, write_sorted_csv  # noqa: E402


# --- the Python versions (one call per row) ---------------------------------------------
def price_to_cents(price):
    return int(Decimal(price) * 100)


def hour_of(event_time):
    return event_time[11:13]


def epoch_seconds(event_time):
    return calendar.timegm(time.strptime(event_time[:19], "%Y-%m-%d %H:%M:%S"))


def clean_columns(lines, variant):
    """price_cents, hour, ts for every valid line, computed by built-ins or by Python UDFs."""
    f = F.split("value", ",", -1)
    event_time, price = F.get(f, 0), F.get(f, 6)
    real_date = F.try_to_timestamp(F.substring(event_time, 1, 19), F.lit("yyyy-MM-dd HH:mm:ss")).isNotNull()
    valid = lines.where((F.size(f) == config.NUM_FIELDS) & price.rlike(config.PRICE_RE)
                        & event_time.rlike(config.TIME_RE) & real_date)
    if variant == "builtin":
        return valid.select(
            (price.cast("decimal(12,2)") * 100).cast("long").alias("price_cents"),
            F.substring(event_time, 12, 2).alias("hour"),
            F.unix_timestamp(F.substring(event_time, 1, 19), "yyyy-MM-dd HH:mm:ss").alias("ts"))
    cents_udf = F.udf(price_to_cents, LongType())
    hour_udf = F.udf(hour_of, StringType())
    ts_udf = F.udf(epoch_seconds, LongType())
    return valid.select(cents_udf(price).alias("price_cents"), hour_udf(event_time).alias("hour"),
                        ts_udf(event_time).alias("ts"))


def main():
    parser = argparse.ArgumentParser(description="Python UDF vs built-in functions")
    parser.add_argument("--input", nargs="+", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--variant", choices=["udf", "builtin"], required=True)
    parser.add_argument("--partitions", type=int, default=48)
    parser.add_argument("--aqe", action="store_true")
    args = parser.parse_args()

    spark = build_spark("ShopPulse-udf", shuffle_partitions=args.partitions, aqe=args.aqe)
    # Classic row-at-a-time UDFs (no Arrow batching), the case this experiment is about.
    spark.conf.set("spark.sql.execution.pythonUDF.arrow.enabled", "false")

    start = time.perf_counter()
    lines = spark.read.text(args.input).where(F.col("value") != config.HEADER)
    cleaned = clean_columns(lines, args.variant)
    # Sums force every column to be computed; they must be equal for both variants.
    rows = [tuple(r) for r in cleaned.groupBy("hour").agg(
        F.count("*").alias("rows"), F.sum("price_cents").alias("price_cents"),
        F.sum("ts").alias("ts_sum")).collect()]
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    write_sorted_csv(rows, ["hour", "rows", "price_cents", "ts_sum"], out / "clean_check.csv")

    timings = {"rows_read": sum(r[1] for r in rows), "variant": args.variant,
               "total_s": round(time.perf_counter() - start, 3)}
    timings.update(stage_metrics(spark))
    print(json.dumps(timings))
    spark.stop()


if __name__ == "__main__":
    main()

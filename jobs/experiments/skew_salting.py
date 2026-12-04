"""Load imbalance (skew) and the salting fix (CLAUDE.md §8.5, Part 2 item 4).

Question answered: for every product, how many events does it have, and how many events
does its whole category have? (the dashboard shows a product's share of its category).

This needs a join of the events with per-category totals on category_code. A join cannot
add up rows before the shuffle, so every event of a category goes to ONE task. The category
"unknown" is very large, so one task gets far more work than the others: skew.
Broadcast joins are switched off on purpose, to model a dimension table too big to broadcast.

Salting with K values: the events get salt = hash(user_session) mod K, and the category
totals are copied K times (salt 0..K-1). Joining on (category_code, salt) spreads a hot
category over K tasks. K = 1 is the plain, unsalted join. The output is identical for every K
(the salt only changes where rows are processed, and all values are integers).

Usage:
    spark-submit --master "local[4]" jobs/experiments/skew_salting.py --input data/subset_10pct.csv \\
        --out out/skew --salt 16 [--aqe]
"""
import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from pyspark.sql import functions as F  # noqa: E402

from jobs.common import build_spark, collect_rows, read_events, stage_metrics, write_sorted_csv  # noqa: E402


def product_category_share(clean, salt):
    """product_id, product_events, category_events -- via a (salted) shuffle join."""
    category_totals = clean.groupBy("category_code").agg(F.count("*").alias("category_events"))

    # Copy each category row K times, once per salt value (K = 1: no change).
    salts = F.explode(F.sequence(F.lit(0), F.lit(salt - 1))).alias("salt")
    right = category_totals.select("category_code", "category_events", salts)
    # Deterministic salt from the session id (not random), so every run is identical.
    left = clean.withColumn("salt", F.pmod(F.xxhash64("user_session"), F.lit(salt)).cast("int"))

    joined = left.join(right, ["category_code", "salt"])
    return joined.groupBy("product_id").agg(
        F.count("*").alias("product_events"), F.max("category_events").alias("category_events"))


def main():
    parser = argparse.ArgumentParser(description="Skew and salting experiment")
    parser.add_argument("--input", nargs="+", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--partitions", type=int, default=48)
    parser.add_argument("--salt", type=int, default=1, help="K salt values (1 = no salting)")
    parser.add_argument("--aqe", action="store_true", help="let AQE split skewed join partitions")
    args = parser.parse_args()

    spark = build_spark("ShopPulse-skew", shuffle_partitions=args.partitions, aqe=args.aqe)
    spark.conf.set("spark.sql.autoBroadcastJoinThreshold", "-1")  # force a shuffle join

    start = time.perf_counter()
    events = read_events(spark, args.input).cache()
    clean = events.where("ok").drop("ok")
    rows_read = events.count()
    rows = collect_rows(product_category_share(clean, args.salt))
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    write_sorted_csv(rows, ["product_id", "product_events", "category_events"], out / "product_share.csv")
    timings = {"rows_read": rows_read, "salt": args.salt, "aqe": args.aqe,
               "total_s": round(time.perf_counter() - start, 3)}
    timings.update(stage_metrics(spark))
    print(json.dumps(timings))
    spark.stop()


if __name__ == "__main__":
    main()

"""ShopPulse Spark job: main entry point (CLAUDE.md §6.4).

Usage:
    spark-submit --master local[4] jobs/shoppulse.py --input data/2019-Oct.csv --out out/run1 --run-id run1
"""
import argparse
import json
import sys
import time
from pathlib import Path

# spark-submit puts jobs/ on the path, not the repo root; add it so `config` and `jobs` import.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from pyspark.sql import functions as F  # noqa: E402

import config  # noqa: E402
from jobs import analyses  # noqa: E402
from jobs.common import build_spark, collect_rows, read_events, stage_metrics, write_sorted_csv  # noqa: E402

HEADERS = {
    "funnel": ["category_code", "event_type", "events", "revenue_cents"],
    "brand_funnel": ["brand", "event_type", "events", "revenue_cents"],
    "trends": ["date", "hour", "views", "carts", "purchases", "revenue_cents"],
    "products": ["product_id", "views", "carts", "purchases", "revenue_cents"],
    "abandonment": ["product_id", "abandoned_sessions"],
    "abandonment_summary": ["sessions", "cart_sessions", "abandoned_sessions"],
    "bots": ["user_session", "user_id", "events", "views", "duration_s"],
    "summary": ["rows_read", "rows_malformed", "rows_clean", "rows_no_session"],
}


def split_sessions(clean, strategy, partitions):
    """Rows with a session, optionally partitioned by user_session (§6.4, §8.2)."""
    with_session = clean.where(F.col("user_session") != "")
    if strategy == "hash":
        return with_session.repartition(partitions, "user_session")
    if strategy == "range":
        return with_session.repartitionByRange(partitions, "user_session")
    return with_session  # "none": the groupBy shuffle does the partitioning


def run(spark, input_paths, out_dir, run_id="dev", partitions=48, strategy="hash",
        bot_min_views=config.BOT_MIN_VIEWS, bot_views_per_min=config.BOT_VIEWS_PER_MIN):
    """Run every analysis, write the result CSVs and return a dict of timings."""
    timings = {"run_id": run_id, "impl": "spark", "strategy": strategy, "partitions": partitions,
               "app_id": spark.sparkContext.applicationId}  # names the event log file in logs/
    start = time.perf_counter()

    # 1. Read and clean; cache because every analysis reuses it.
    events = read_events(spark, [str(p) for p in input_paths]).cache()
    clean = events.where("ok").drop("ok")
    timings["rows_read"] = events.count()  # triggers the read and fills the cache
    after_read = time.perf_counter()
    timings["read_clean_s"] = round(after_read - start, 3)

    # 2. Session data, partitioned once and cached for both session analyses.
    session_events = split_sessions(clean, strategy, partitions).cache()
    session_totals = analyses.sessions(session_events).cache()

    results = {
        "funnel": lambda: analyses.funnel(clean, "category_code"),
        "brand_funnel": lambda: analyses.funnel(clean, "brand"),
        "trends": lambda: analyses.trends(clean),
        "products": lambda: analyses.products(clean),
        "abandonment": lambda: analyses.abandonment(session_events, session_totals),
        "abandonment_summary": lambda: analyses.abandonment_summary(session_totals),
        "bots": lambda: analyses.bots(session_totals, bot_min_views, bot_views_per_min),
        "summary": lambda: analyses.summary(events),
    }

    # 3. Each analysis: run on the cluster, collect the small result, sort and write on the driver.
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    write_s = 0.0  # serial driver-side sort + write time (part of Amdahl's serial fraction)
    for name, make_df in results.items():
        t0 = time.perf_counter()
        rows = collect_rows(make_df())
        t1 = time.perf_counter()
        write_sorted_csv(rows, HEADERS[name], out / f"{name}.csv")
        t2 = time.perf_counter()
        timings[f"{name}_s"] = round(t2 - t0, 3)
        write_s += t2 - t1

    end = time.perf_counter()
    timings["analyses_s"] = round(end - after_read - write_s, 3)
    timings["write_s"] = round(write_s, 3)
    timings["total_s"] = round(end - start, 3)
    timings.update(stage_metrics(spark))  # compute vs shuffle, summed over all stages

    for df in (session_totals, session_events, events):
        df.unpersist()
    return timings


def main():
    parser = argparse.ArgumentParser(description="ShopPulse Spark job")
    parser.add_argument("--input", nargs="+", required=True, help="one or more event CSV files")
    parser.add_argument("--out", required=True, help="output directory for result CSVs")
    parser.add_argument("--run-id", default="dev")
    parser.add_argument("--partitions", type=int, default=48, help="shuffle partitions")
    parser.add_argument("--session-partitioning", choices=["hash", "none", "range"], default="hash")
    parser.add_argument("--aqe", action="store_true", help="enable Adaptive Query Execution")
    parser.add_argument("--event-log", action="store_true", help="write Spark event logs to logs/")
    parser.add_argument("--bot-min-views", type=int, default=config.BOT_MIN_VIEWS)
    parser.add_argument("--bot-views-per-min", type=int, default=config.BOT_VIEWS_PER_MIN)
    args = parser.parse_args()

    spark = build_spark(shuffle_partitions=args.partitions, aqe=args.aqe, event_log=args.event_log)
    timings = run(spark, args.input, args.out, args.run_id, args.partitions,
                  args.session_partitioning, args.bot_min_views, args.bot_views_per_min)
    timings["master"] = spark.sparkContext.master
    timings["aqe"] = args.aqe
    print(json.dumps(timings))  # one JSON line, read later by scripts/run_bench.py
    spark.stop()


if __name__ == "__main__":
    main()

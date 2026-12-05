"""Shared-state bug and its fix (CLAUDE.md §8.3, Part 2 item 4).

Part A (Spark): count purchase events
  wrong - add to an ordinary driver variable inside foreach: every task updates its own
          copy of the variable (the function is serialised and sent to the task), so the
          driver's variable never changes.
  right - a Spark accumulator: each task's additions are sent back and merged on the driver.
  check - the same count with the DataFrame API.

Part B (threads, one process): N threads add 1 to a shared counter many times
  wrong - read the counter, then write counter + 1 (a read-modify-write that is not atomic):
          two threads can read the same value, so updates are lost.
  right - the same code inside a threading.Lock, so only one thread does it at a time.
  (time.sleep(0) between the read and the write lets the OS switch threads there, which makes
  the lost updates easy to see; without it they still happen, only less often.)

Usage:
    spark-submit --master "local[4]" jobs/experiments/race_demo.py --input data/sample.csv
"""
import argparse
import json
import sys
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from pyspark.sql import functions as F  # noqa: E402

from jobs.common import build_spark, read_events  # noqa: E402

purchases_seen = 0  # the "wrong" driver-side counter


def spark_demo(spark, paths):
    clean = read_events(spark, paths).where("ok").select("event_type").cache()
    rows = clean.rdd

    global purchases_seen
    purchases_seen = 0

    def wrong(row):
        global purchases_seen
        if row.event_type == "purchase":
            purchases_seen += 1  # changes the copy inside the task, not the driver's variable

    rows.foreach(wrong)

    accumulator = spark.sparkContext.accumulator(0)

    def right(row):
        if row.event_type == "purchase":
            accumulator.add(1)  # sent back to the driver when the task finishes

    rows.foreach(right)

    truth = clean.where(F.col("event_type") == "purchase").count()
    return {"driver_variable": purchases_seen, "accumulator": accumulator.value, "dataframe_count": truth}


def thread_demo(threads=4, increments=20000):
    expected = threads * increments

    def run(use_lock):
        state = {"counter": 0}
        lock = threading.Lock()

        def worker():
            for _ in range(increments):
                if use_lock:
                    with lock:
                        value = state["counter"]
                        time.sleep(0)
                        state["counter"] = value + 1
                else:
                    value = state["counter"]
                    time.sleep(0)  # let another thread run between the read and the write
                    state["counter"] = value + 1

        workers = [threading.Thread(target=worker) for _ in range(threads)]
        start = time.perf_counter()
        for w in workers:
            w.start()
        for w in workers:
            w.join()
        return state["counter"], round(time.perf_counter() - start, 3)

    unsafe, unsafe_s = run(use_lock=False)
    safe, safe_s = run(use_lock=True)
    return {"threads": threads, "expected": expected, "without_lock": unsafe, "with_lock": safe,
            "lost_updates": expected - unsafe, "without_lock_s": unsafe_s, "with_lock_s": safe_s}


def main():
    parser = argparse.ArgumentParser(description="Race condition demo: wrong vs right")
    parser.add_argument("--input", nargs="+", required=True)
    args = parser.parse_args()

    spark = build_spark("ShopPulse-race-demo")
    result = {"spark": spark_demo(spark, args.input), "threads": thread_demo()}
    spark.stop()
    print(json.dumps(result))


if __name__ == "__main__":
    main()

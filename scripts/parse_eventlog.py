"""Compute vs communication time from Spark event logs (CLAUDE.md §10.4).

A Spark event log is a JSON-lines file: one event per line. Every finished task writes a
"SparkListenerTaskEnd" event with its metrics; we add them up over the whole run:

  compute_s        sum of "Executor Run Time" (ms)       time tasks spent running
  shuffle_wait_s   sum of "Fetch Wait Time" (ms)         time tasks waited for shuffle data from other nodes
  shuffle_write_s  sum of "Shuffle Write Time" (ns)      time tasks spent writing shuffle files
  shuffle_bytes    sum of "Shuffle Bytes Written"        data handed to the next stage
  remote_bytes     sum of "Remote Bytes Read"            shuffle data that crossed the network
  shuffle_share    (shuffle_wait_s + shuffle_write_s) / compute_s   (target T5)

and, for fault-tolerance runs: failed tasks, removed executors and stage re-attempts (lineage
recomputation after a lost node). task_s_per_host shows how the work was spread over the laptops.
Field names checked against spark-core_2.13-4.3.0.jar (JsonProtocol); tested on a hand-written log.
Checked on the cluster logs of 20 Dec 2026: compute_s equals the job's own compute_s (REST API) in every run without stage retries.

Usage:
    python scripts/parse_eventlog.py logs/<app id> [more logs ...] [--csv results/eventlog.csv]
"""
import argparse
import csv
import json
from pathlib import Path


def parse(path):
    """Return a dict of summed task metrics and failure counts for one event log file."""
    totals = {"compute_ms": 0, "fetch_wait_ms": 0, "shuffle_write_ns": 0, "shuffle_bytes": 0, "remote_bytes": 0}
    per_host_ms = {}
    tasks = failed_tasks = executors_removed = stage_retries = 0
    start_ms = end_ms = None

    with open(path, encoding="utf-8") as f:
        for line in f:
            event = json.loads(line)
            kind = event["Event"]
            if kind == "SparkListenerApplicationStart":
                start_ms = event["Timestamp"]
            elif kind == "SparkListenerApplicationEnd":
                end_ms = event["Timestamp"]
            elif kind == "SparkListenerExecutorRemoved":
                executors_removed += 1
            elif kind == "SparkListenerStageCompleted" and event["Stage Info"]["Stage Attempt ID"] > 0:
                stage_retries += 1  # a stage run again, e.g. to recompute lost shuffle output
            elif kind == "SparkListenerTaskEnd":
                tasks += 1
                info = event["Task Info"]
                if info["Failed"] or info["Killed"]:
                    failed_tasks += 1
                metrics = event.get("Task Metrics") or {}  # a task lost with its executor may have none
                run_ms = metrics.get("Executor Run Time", 0)
                read = metrics.get("Shuffle Read Metrics", {})
                write = metrics.get("Shuffle Write Metrics", {})
                totals["compute_ms"] += run_ms
                totals["fetch_wait_ms"] += read.get("Fetch Wait Time", 0)
                totals["remote_bytes"] += read.get("Remote Bytes Read", 0)
                totals["shuffle_write_ns"] += write.get("Shuffle Write Time", 0)
                totals["shuffle_bytes"] += write.get("Shuffle Bytes Written", 0)
                per_host_ms[info["Host"]] = per_host_ms.get(info["Host"], 0) + run_ms

    compute_s = totals["compute_ms"] / 1000
    shuffle_wait_s = totals["fetch_wait_ms"] / 1000
    shuffle_write_s = totals["shuffle_write_ns"] / 1e9
    return {
        "app_id": Path(path).name,
        "app_s": round((end_ms - start_ms) / 1000, 3) if start_ms and end_ms else "",
        "tasks": tasks,
        "compute_s": round(compute_s, 3),
        "shuffle_wait_s": round(shuffle_wait_s, 3),
        "shuffle_write_s": round(shuffle_write_s, 3),
        "shuffle_share": round((shuffle_wait_s + shuffle_write_s) / compute_s, 4) if compute_s else "",
        "shuffle_bytes": totals["shuffle_bytes"],
        "remote_bytes": totals["remote_bytes"],
        "failed_tasks": failed_tasks,
        "executors_removed": executors_removed,
        "stage_retries": stage_retries,
        # "host=seconds" pairs; written as one field so the CSV keeps a fixed set of columns.
        "task_s_per_host": " ".join(f"{h}={ms / 1000:.1f}" for h, ms in sorted(per_host_ms.items())),
    }


def main():
    parser = argparse.ArgumentParser(description="Sum task metrics from Spark event logs")
    parser.add_argument("logs", nargs="+", help="event log files (logs/<app id>)")
    parser.add_argument("--csv", help="append one row per log to this CSV file")
    args = parser.parse_args()

    rows = [parse(path) for path in args.logs]
    for row in rows:
        print(json.dumps(row))
    if args.csv:
        path = Path(args.csv)
        new_file = not path.exists()
        with open(path, "a", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(rows[0]), lineterminator="\n")
            if new_file:
                writer.writeheader()
            writer.writerows(rows)


if __name__ == "__main__":
    main()

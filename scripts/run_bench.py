"""Run one configuration several times and append the timings to results/timings.csv (§10).

--warmup untimed runs first (default 1: OS page cache + JVM warm-up), then --repeats timed runs.
Each run prints one JSON line; its fields are copied into the matching CSV columns.

Usage:
    python scripts/run_bench.py --impl baseline --input data/sample.csv --dataset sample
    python scripts/run_bench.py --impl spark --master "local[1]" --input data/sample.csv --dataset sample
"""
import argparse
import csv
import json
import os
import shutil
import statistics
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# Which Spark script each experiment runs (Part 2, CLAUDE.md §8).
JOBS = {
    "main": "jobs/shoppulse.py",
    "partitioning": "jobs/shoppulse.py",
    "skew": "jobs/experiments/skew_salting.py",
    "udf": "jobs/experiments/udf_vs_builtin.py",
}
TIMINGS = ROOT / "results" / "timings.csv"
COLUMNS = (
    "run_id,part,impl,master,nodes,cores_per_node,total_cores,strategy,partitions,salt,aqe,"
    "dataset,rows,repeat,total_s,read_clean_s,analyses_s,write_s,compute_s,shuffle_wait_s,"
    "shuffle_write_s,shuffle_bytes,failure,recovery_s,compare_ok,peak_mem_mb,app_id,experiment,task_skew,shuffle_skew"
).split(",")


def build_command(args, out_dir):
    """The command line for one run of the chosen implementation."""
    if args.impl in ("baseline", "baseline-parse"):
        cmd = [sys.executable, "-m", "baseline.baseline", "--input", *args.input, "--out", str(out_dir)]
        return cmd + (["--parse-only"] if args.impl == "baseline-parse" else [])

    spark_submit = shutil.which("spark-submit", path=str(Path(sys.executable).parent))
    cmd = [spark_submit, "--master", args.master, "--driver-memory", args.driver_memory,
           str(ROOT / JOBS[args.experiment]),
           "--input", *args.input, "--out", str(out_dir), "--partitions", str(args.partitions)]
    if args.experiment in ("main", "partitioning"):
        cmd += ["--session-partitioning", args.strategy]
    elif args.experiment == "skew":
        cmd += ["--salt", str(args.salt)]
    elif args.experiment == "udf":
        cmd += ["--variant", args.strategy]
    return cmd + (["--aqe"] if args.aqe else [])


def run_once(args, out_dir):
    """Run once and return the JSON timing line it printed, as a dict."""
    env = dict(os.environ, PYSPARK_PYTHON=sys.executable)  # same Python for driver and workers
    result = subprocess.run(build_command(args, out_dir), cwd=ROOT, env=env,
                            capture_output=True, text=True)
    if result.returncode != 0:
        sys.exit(f"run failed (exit {result.returncode}):\n{result.stderr[-3000:]}")
    return json.loads(result.stdout.strip().splitlines()[-1])


def cores_of(args):
    """Cores used: 1 for the baseline, n for local[n]. Cluster runs fill this in later steps."""
    if args.impl != "spark":
        return 1
    if args.master.startswith("local[") and args.master[6:-1].isdigit():
        return int(args.master[6:-1])
    return ""


def already_measured(args):
    """True if timings.csv already has at least --repeats runs of exactly this configuration (to resume)."""
    if not TIMINGS.exists():
        return False
    is_spark = args.impl == "spark"
    wanted = {"part": str(args.part), "impl": args.impl, "experiment": args.experiment,
              "master": args.master if is_spark else "", "dataset": args.dataset,
              "strategy": args.strategy if is_spark else "",
              "partitions": str(args.partitions) if is_spark else "",
              "aqe": str(int(args.aqe)) if is_spark else "",
              "salt": str(args.salt) if args.experiment == "skew" else ""}
    with open(TIMINGS, newline="", encoding="utf-8") as f:
        done = sum(all(row[k] == v for k, v in wanted.items()) for row in csv.DictReader(f))
    return done >= args.repeats


def main():
    parser = argparse.ArgumentParser(description="Repeat one configuration; append to results/timings.csv")
    parser.add_argument("--impl", choices=["baseline", "baseline-parse", "spark"], required=True)
    parser.add_argument("--input", nargs="+", required=True)
    parser.add_argument("--dataset", required=True, help="short name, e.g. sample or oct")
    parser.add_argument("--master", default="local[1]")
    parser.add_argument("--partitions", type=int, default=48)
    parser.add_argument("--experiment", choices=list(JOBS), default="main")
    parser.add_argument("--strategy", default="hash",
                        help="main/partitioning: hash|none|range; udf: udf|builtin")
    parser.add_argument("--salt", type=int, default=1, help="skew experiment: number of salt values K")
    parser.add_argument("--aqe", action="store_true")
    parser.add_argument("--driver-memory", default="4g", help="Spark driver JVM heap (local mode: all memory)")
    parser.add_argument("--part", type=int, default=1, help="course part (1, 2 or 3)")
    parser.add_argument("--repeats", type=int, default=5)
    parser.add_argument("--warmup", type=int, default=1, help="untimed runs first (0 for very long runs)")
    parser.add_argument("--skip-done", action="store_true",
                        help="do nothing if timings.csv already holds --repeats runs of this configuration")
    args = parser.parse_args()

    if args.skip_done and already_measured(args):
        print(f"skip: {args.experiment} {args.master} {args.strategy} {args.partitions} already measured")
        return

    is_spark = args.impl == "spark"
    run_id = (f"{args.impl}-{args.experiment}-{args.master if is_spark else 'seq'}-{args.dataset}-"
              f"{time.strftime('%Y%m%d-%H%M%S')}")
    out_dir = ROOT / "out" / "bench" / run_id
    cores = cores_of(args)

    for _ in range(args.warmup):
        run_once(args, out_dir)  # warm-up, not recorded
    rows = []
    for repeat in range(1, args.repeats + 1):
        timing = run_once(args, out_dir)
        row = {column: timing.get(column, "") for column in COLUMNS}
        row.update(
            run_id=run_id, part=args.part, impl=args.impl, master=args.master if is_spark else "",
            nodes=1, cores_per_node=cores, total_cores=cores, dataset=args.dataset,
            rows=timing["rows_read"], repeat=repeat, failure=0,
            strategy=args.strategy if is_spark else "", partitions=args.partitions if is_spark else "",
            aqe=int(args.aqe) if is_spark else "", experiment=args.experiment,
            salt=args.salt if args.experiment == "skew" else "",
        )
        rows.append(row)
        print(f"repeat {repeat}: total_s = {timing['total_s']}", flush=True)

    TIMINGS.parent.mkdir(exist_ok=True)
    new_file = not TIMINGS.exists()
    with open(TIMINGS, "a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=COLUMNS, lineterminator="\n")
        if new_file:
            writer.writeheader()
        writer.writerows(rows)

    median = statistics.median(r["total_s"] for r in rows)
    print(f"{run_id}: median total_s = {median} over {args.repeats} runs -> {TIMINGS}")


if __name__ == "__main__":
    main()

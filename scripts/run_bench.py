"""Run one configuration several times and append the timings to results/timings.csv (§10).

--warmup untimed runs first (default 1: OS page cache + JVM warm-up), then --repeats timed runs.
Each run prints one JSON line; its fields are copied into the matching CSV columns.

Usage:
    python scripts/run_bench.py --impl baseline --input data/sample.csv --dataset sample
    python scripts/run_bench.py --impl spark --master "local[1]" --input data/sample.csv --dataset sample

Cluster (Part 3, on PC-1 after `source cluster/cluster.env`):
    python scripts/run_bench.py --impl spark --part 3 --master spark://pc1:7077 --nodes 3 \
        --cores-per-node 4 --input /data/shoppulse/2019-Oct.csv --dataset oct --event-log \
        --reference out/baseline-oct [--kill pc2 --kill-after 60]
--kill runs cluster/kill_worker.sh during every timed run (failure = 1) and restarts that worker after it.
--reference compares every run's output with a baseline output directory (compare_ok = 1 if IDENTICAL).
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

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from scripts.compare import compare_dirs  # noqa: E402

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
        cmd += ["--session-partitioning", args.strategy] + (["--event-log"] if args.event_log else [])
    elif args.experiment == "skew":
        cmd += ["--salt", str(args.salt)]
    elif args.experiment == "udf":
        cmd += ["--variant", args.strategy]
    return cmd + (["--aqe"] if args.aqe else [])


def run_once(args, out_dir, kill=False):
    """Run once and return the JSON timing line it printed, as a dict.

    kill=True also starts cluster/kill_worker.sh, which waits --kill-after seconds and then kills
    the worker on --kill while the job runs; the job must still finish (Spark re-runs the lost tasks).
    """
    env = dict(os.environ, PYSPARK_PYTHON=sys.executable)  # same Python for driver and workers
    job = subprocess.Popen(build_command(args, out_dir), cwd=ROOT, env=env,
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    killer = None
    if kill:
        killer = subprocess.Popen(["bash", str(ROOT / "cluster" / "kill_worker.sh"),
                                   args.kill, str(args.kill_after), args.kill_mode], cwd=ROOT)
    stdout, stderr = job.communicate()
    if killer:
        killer.wait()
        # Bring the worker back so the next run has all nodes again (not part of the measured time).
        subprocess.run(["bash", str(ROOT / "cluster" / "restart_worker.sh"), args.kill], cwd=ROOT, check=True)
    if job.returncode != 0:
        sys.exit(f"run failed (exit {job.returncode}):\n{stderr[-3000:]}")
    return json.loads(stdout.strip().splitlines()[-1])


def cores_of(args):
    """Cores per node: 1 for the baseline, n for local[n], --cores-per-node on a cluster."""
    if args.impl != "spark":
        return 1
    if args.master.startswith("local[") and args.master[6:-1].isdigit():
        return int(args.master[6:-1])
    return args.cores_per_node or ""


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
              "salt": str(args.salt) if args.experiment == "skew" else "",
              "nodes": str(args.nodes), "failure": str(int(bool(args.kill)))}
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
    parser.add_argument("--nodes", type=int, default=1, help="cluster: number of worker laptops in use")
    parser.add_argument("--cores-per-node", type=int, help="cluster: SPARK_WORKER_CORES of each worker")
    parser.add_argument("--event-log", action="store_true", help="main job: write Spark event logs to logs/")
    parser.add_argument("--reference", help="baseline output dir; every run is compared with it")
    parser.add_argument("--kill", help="failure runs: worker host to kill during every timed run, e.g. pc2")
    parser.add_argument("--kill-after", type=float, default=60, help="seconds after the job starts")
    parser.add_argument("--kill-mode", choices=["node", "executor"], default="node")
    parser.add_argument("--skip-done", action="store_true",
                        help="do nothing if timings.csv already holds --repeats runs of this configuration")
    args = parser.parse_args()

    if args.skip_done and already_measured(args):
        print(f"skip: {args.experiment} {args.master} {args.strategy} {args.partitions} already measured")
        return

    is_spark = args.impl == "spark"
    where = f"{args.nodes}n" if args.master.startswith("spark://") else args.master
    run_id = (f"{args.impl}-{args.experiment}-{where if is_spark else 'seq'}{'-fail' if args.kill else ''}-{args.dataset}-"
              f"{time.strftime('%Y%m%d-%H%M%S')}")
    out_dir = ROOT / "out" / "bench" / run_id
    cores = cores_of(args)
    total_cores = cores * args.nodes if cores != "" else ""

    for _ in range(args.warmup):
        run_once(args, out_dir)  # warm-up without failure, not recorded
    rows = []
    for repeat in range(1, args.repeats + 1):
        timing = run_once(args, out_dir, kill=bool(args.kill))
        compare_ok = "" if not args.reference else int(not compare_dirs(args.reference, out_dir))
        row = {column: timing.get(column, "") for column in COLUMNS}
        row.update(
            run_id=run_id, part=args.part, impl=args.impl, master=args.master if is_spark else "",
            nodes=args.nodes, cores_per_node=cores, total_cores=total_cores, dataset=args.dataset,
            rows=timing["rows_read"], repeat=repeat, failure=int(bool(args.kill)), compare_ok=compare_ok,
            strategy=args.strategy if is_spark else "", partitions=args.partitions if is_spark else "",
            aqe=int(args.aqe) if is_spark else "", experiment=args.experiment,
            salt=args.salt if args.experiment == "skew" else "",
        )
        rows.append(row)
        print(f"repeat {repeat}: total_s = {timing['total_s']}"
              + ("" if compare_ok == "" else f", output {'IDENTICAL' if compare_ok else 'DIFFERENT'}"), flush=True)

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

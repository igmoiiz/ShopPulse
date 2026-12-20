#!/usr/bin/env bash
# Part 3 benchmarks on the 3-laptop cluster (CLAUDE.md §8.6, §10.3). Run on PC-1 from the repository root,
# with the cluster set up as in cluster/SETUP.md and no other heavy programs on any laptop:
#     bash scripts/run_part3.sh
# Every configuration: 1 warm-up + 5 timed runs, appended to results/timings.csv.
# Safe to re-run after an interruption: configurations already in timings.csv are skipped.
set -euo pipefail
source cluster/cluster.env

DATA=$DATA_DIR
CORES=${CORES:-4}            # SPARK_WORKER_CORES (cluster/spark-env.sh)
KILL_AFTER=${KILL_AFTER:-105} # seconds after the start; hits the session step (seen in the Spark UI, 20 Dec 2026)
MASTER="spark://$MASTER_HOST:7077"
# Driver 2g (spark-defaults.conf): pc1 has 7.5 GB and also runs a 3g executor; run_bench.py's default is 4g.
# Strategy none: partial totals per session, 3 times less data over the network than hash (results/part3_trials.csv).
BENCH="python scripts/run_bench.py --impl spark --part 3 --master $MASTER --cores-per-node $CORES --driver-memory 2g --strategy none --event-log --skip-done"
HOSTS=(pc1 pc2 pc3)

# Start exactly the first N workers (pc1 first: it also runs the driver).
use_nodes() {
  bash cluster/stop_cluster.sh > /dev/null 2>&1 || true
  bash cluster/start_cluster.sh "${HOSTS[@]:0:$1}"
}

echo "== 0. Baseline reference outputs (sequential, run once)"
[ -f out/baseline-oct/summary.csv ] || python -m baseline.baseline --input "$DATA/2019-Oct.csv" --out out/baseline-oct

echo "== 1. Strong scaling: full October file on 1, 2, 3 workers"
for n in 1 2 3; do
  use_nodes $n
  $BENCH --nodes $n --input "$DATA/2019-Oct.csv" --dataset oct --reference out/baseline-oct
done

echo "== 2. Weak scaling: first n/3 of the file on n workers"
for n in 1 2 3; do
  use_nodes $n
  $BENCH --nodes $n --input "$DATA/subset_${n}of3.csv" --dataset "oct_${n}of3"
done

echo "== 3. Fault tolerance: 3 workers, PC-2 killed ${KILL_AFTER}s into every timed run"
use_nodes 3
$BENCH --nodes 3 --input "$DATA/2019-Oct.csv" --dataset oct --reference out/baseline-oct \
  --kill pc2 --kill-after "$KILL_AFTER"

bash cluster/stop_cluster.sh > /dev/null 2>&1 || true
echo "== done"

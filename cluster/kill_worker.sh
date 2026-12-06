#!/usr/bin/env bash
# Fault injection (CLAUDE.md §8.6): kill Spark on one worker laptop in the middle of a job. Run on PC-1.
#
#   cluster/kill_worker.sh pc2 [delay_s] [node|executor]
#
#   delay_s   wait this many seconds first (default 0), e.g. to hit the session-analysis stage
#   node      (default) kill -9 the worker daemon AND its executor: the laptop is lost to Spark,
#             its running tasks and its shuffle files are gone (fetch failures -> recompute)
#   executor  kill -9 only the executor JVM: the worker daemon stays and starts a new executor
#
# Every kill is logged to logs/failures.log (time, host, mode) for the report.
set -euo pipefail
source "$(dirname "$0")/cluster.env"
HOST=${1:?usage: kill_worker.sh HOST [delay_s] [node|executor]}
DELAY=${2:-0}
MODE=${3:-node}

sleep "$DELAY"
# The [x]yz pattern matches the process "xyz" but not this command line itself.
EXECUTOR='[C]oarseGrainedExecutorBackend'
WORKER='[o]rg.apache.spark.deploy.worker.Worker'
if [ "$MODE" = node ]; then
  ssh "$HOST" "pkill -9 -f '$WORKER'; pkill -9 -f '$EXECUTOR'" || true
else
  ssh "$HOST" "pkill -9 -f '$EXECUTOR'" || true
fi

mkdir -p "$REPO/logs"
echo "$(date '+%Y-%m-%d %H:%M:%S'),$HOST,$MODE,$DELAY" | tee -a "$REPO/logs/failures.log"

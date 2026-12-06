#!/usr/bin/env bash
# Stop the workers on all hosts and the master on PC-1. Run on PC-1.
# Safe to run when some daemons are already stopped (e.g. after kill_worker.sh).
set -uo pipefail   # no -e: keep stopping the other nodes if one is already down
source "$(dirname "$0")/cluster.env"

for host in $WORKER_HOSTS; do
  ssh "$host" "source $REPO/cluster/cluster.env && \"\$SPARK_HOME/sbin/spark-daemon.sh\" stop \
    org.apache.spark.deploy.worker.Worker 1"
done
"$SPARK_HOME/sbin/spark-daemon.sh" stop org.apache.spark.deploy.master.Master 1

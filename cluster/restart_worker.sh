#!/usr/bin/env bash
# Start the worker on HOST again after kill_worker.sh, and wait until it has re-registered.
# Run on PC-1; run_bench.py calls it after every failure run so the next run has all nodes again.
#
#   cluster/restart_worker.sh pc2
#
# The master only notices a killed worker after spark.worker.timeout (60 s by default): until then it
# still lists the old worker as ALIVE and refuses a new worker at the same address. So we wait until
# a worker id appears that was not there before (worker ids contain their start time).
set -euo pipefail
source "$(dirname "$0")/cluster.env"
HOST=${1:?usage: restart_worker.sh HOST}

alive_ids() {
  curl -s "http://$MASTER_HOST:8080/json/" | python3 -c \
    'import json, sys; print(" ".join(w["id"] for w in json.load(sys.stdin)["workers"] if w["state"] == "ALIVE"))'
}
BEFORE=$(alive_ids)

# A killed worker leaves a stale pid file; "stop" removes it (and does nothing else if no process runs).
ssh "$HOST" "source $REPO/cluster/cluster.env && \
  \"\$SPARK_HOME/sbin/spark-daemon.sh\" stop org.apache.spark.deploy.worker.Worker 1; \
  \"\$SPARK_HOME/sbin/spark-daemon.sh\" start org.apache.spark.deploy.worker.Worker 1 \
  --webui-port 8081 spark://$MASTER_HOST:7077"

for _ in $(seq 60); do
  for id in $(alive_ids); do
    case " $BEFORE " in
      *" $id "*) ;;                                     # an old worker
      *) echo "worker on $HOST is back ($id)"; exit 0 ;;  # a new one has registered
    esac
  done
  sleep 2
done
echo "worker on $HOST did not re-register within 120 s; see logs/daemons/ on $HOST" >&2
exit 1

#!/usr/bin/env bash
# Start the Spark master on PC-1 and a worker on each given host, then wait until all are registered.
# Run on PC-1. Uses passwordless ssh to the workers (SETUP.md step 6).
#
#   cluster/start_cluster.sh                 # master + workers on pc1 pc2 pc3
#   cluster/start_cluster.sh pc1 pc2         # only 2 workers (strong/weak scaling with fewer nodes)
set -euo pipefail
source "$(dirname "$0")/cluster.env"
HOSTS=${*:-$WORKER_HOSTS}
WANTED=$(echo $HOSTS | wc -w)

# spark-daemon.sh runs a Spark class in the background with logs in SPARK_LOG_DIR
# (the pip package has no start-master.sh / start-worker.sh, which only call spark-daemon.sh).
"$SPARK_HOME/sbin/spark-daemon.sh" start org.apache.spark.deploy.master.Master 1 \
  --host "$MASTER_HOST" --port 7077 --webui-port 8080

for host in $HOSTS; do
  echo "starting worker on $host"
  # \$ makes the variable expand on the remote node, after it has sourced its own cluster.env.
  ssh "$host" "source $REPO/cluster/cluster.env && \"\$SPARK_HOME/sbin/spark-daemon.sh\" start \
    org.apache.spark.deploy.worker.Worker 1 --webui-port 8081 spark://$MASTER_HOST:7077"
done

# The master's web UI also serves its state as JSON; wait until every worker is ALIVE.
for _ in $(seq 30); do
  ALIVE=$(curl -s "http://$MASTER_HOST:8080/json/" | python3 -c \
    'import json, sys; print(sum(w["state"] == "ALIVE" for w in json.load(sys.stdin)["workers"]))' 2>/dev/null || echo 0)
  if [ "$ALIVE" -ge "$WANTED" ]; then
    echo "cluster ready: $ALIVE workers alive (http://$MASTER_HOST:8080)"
    exit 0
  fi
  sleep 2
done
echo "only $ALIVE of $WANTED workers registered; see logs/daemons/ on each node" >&2
exit 1

#!/usr/bin/env bash
# Read by Spark's master and worker daemons on every node (SPARK_CONF_DIR = this folder).
# Ports are fixed so the firewall rules in SETUP.md stay valid.

export SPARK_MASTER_HOST=pc1
export SPARK_MASTER_PORT=7077
export SPARK_MASTER_WEBUI_PORT=8080
export SPARK_WORKER_PORT=7078
export SPARK_WORKER_WEBUI_PORT=8081

# Every worker offers the same resources (equal executors, CLAUDE.md §6.5).
# Cores = physical cores of the smallest laptop; memory = about 60% of the smallest laptop's RAM.
# TODO(verify): set both from results/hardware.csv once the three laptops are recorded.
export SPARK_WORKER_CORES=${SPARK_WORKER_CORES:-4}
export SPARK_WORKER_MEMORY=${SPARK_WORKER_MEMORY:-5g}

export PYSPARK_PYTHON="$HOME/ShopPulse/.venv/bin/python"   # same Python on driver and workers
export SPARK_LOG_DIR="$HOME/ShopPulse/logs/daemons"         # master/worker logs (git-ignored)
export SPARK_PID_DIR="$HOME/ShopPulse/logs/daemons"

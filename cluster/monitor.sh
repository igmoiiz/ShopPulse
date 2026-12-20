#!/usr/bin/env bash
# Live view of one node for the demo: CPU and memory (htop) above, the Spark worker's log below.
# Run on the node itself. Needs: sudo apt install -y htop tmux
#
#   bash cluster/monitor.sh        # Ctrl+B then D closes the view; Spark is not affected
set -euo pipefail
NODE=$(hostname)
LOG="$HOME/ShopPulse/logs/daemons/spark-$USER-org.apache.spark.deploy.worker.Worker-1-$NODE.out"
# kill_worker.sh kills every process whose command line names the Worker class, so follow the log through a short link.
ln -sfn "$LOG" "$HOME/worker.log"

tmux kill-session -t monitor 2>/dev/null || true
tmux new-session -d -s monitor -x 150 -y 45 "htop --delay=10"
# tail -F waits for the log if the worker has not been started yet.
tmux split-window -v -l 35% -t monitor "echo 'Spark worker log on $NODE (waiting for the cluster to start)'; tail -n 20 -F '$HOME/worker.log' 2>/dev/null"
tmux set-option -t monitor status-style "bg=blue,fg=white,bold" > /dev/null
tmux set-option -t monitor status-left-length 60 > /dev/null
tmux set-option -t monitor status-left "  ShopPulse node: $NODE  " > /dev/null
tmux set-option -t monitor window-status-current-format "" > /dev/null
tmux set-option -t monitor window-status-format "" > /dev/null
tmux set-option -t monitor status-right "  %H:%M:%S  " > /dev/null
tmux set-option -t monitor status-interval 1 > /dev/null
tmux attach -t monitor

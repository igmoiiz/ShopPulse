# Demo script (5 to 7 minutes)

Everything is typed on pc1. All numbers come from the final report.

## Before recording

1. All three machines on, plugged in, sleep off.
2. On pc1 and pc2: `sudo apt install -y htop tmux` (once), then `bash ~/ShopPulse/cluster/monitor.sh`.
   pc3's monitor runs in its own window on the Windows PC.
3. On pc1, a second terminal:
   ```bash
   cd ~/ShopPulse && source cluster/cluster.env
   bash cluster/stop_cluster.sh; bash cluster/start_cluster.sh
   ```
4. On pc1, open `http://pc1:8080` in the browser.
5. Do one full practice run. A full month run takes several minutes, so cut the waiting time out of the
   video or speed it up, and say so in the video.

## Script

| Time | Show | Say |
|---|---|---|
| 0:00 | Title page of the report | "ShopPulse turns 42 million shop events, 5.7 GB, into answers: what sells, where customers give up, and which visitors are bots. It runs on three ordinary machines and survives the loss of one." |
| 0:30 | `http://pc1:8080` | "Three workers, four cores each. pc1 is an Ubuntu laptop, pc2 a Windows laptop with WSL, pc3 a virtual machine on a desktop PC." |
| 1:00 | pc1: start the job (command 1), then the three monitors | "The driver on pc1 cuts the file into 43 blocks. Every free core takes the next one, so all three processors are busy." |
| 1:45 | `http://pc1:4040/stages/` | "Each row is one stage. Shuffle Write is the data the machines must exchange. Over Wi-Fi this is our slowest part, and the report measures it." |
| 2:30 | pc1, third terminal: kill pc2 (command 2) when stage 10 or 12 is active | "Now we lose a machine in the middle of the job." |
| 2:45 | pc2's monitor, then `http://pc1:4040/executors/` | "pc2 is dead, with failed tasks. Nobody restarts anything. Spark runs the lost tasks again on the other two machines." |
| 4:00 | pc1: job ends, compare (command 3) | "IDENTICAL. Every byte matches the simple Python program, even though a machine died. We use only whole numbers, so the order of the work cannot change the result." |
| 4:30 | Dashboard (command 4): Funnel, Trends, Abandonment, Bots | One sentence per page about what a shop manager learns from it. |
| 6:00 | Performance page or the charts in the report | "Plain Python takes 373 s, Spark on one machine 287 s and on three machines 299 s. The step without network use became 2.5 times faster. The Wi-Fi moved only a few MB per second, far below our plan, so waiting for data cost more than the extra cores gained." |
| 6:30 | Report, targets table | "We set eight targets in Part 1 and report honestly which were met: 4 of 8. Correctness and fault tolerance yes, cluster speedup no, because of the Wi-Fi." |

## Commands

```bash
# 1. start the job
spark-submit jobs/shoppulse.py --input /data/shoppulse/2019-Oct.csv --out out/demo --run-id demo --session-partitioning none --event-log
```
```bash
# 2. lose pc2 (other terminal, in ~/ShopPulse)
bash cluster/kill_worker.sh pc2
```
```bash
# 3. prove that the answer is still right
python scripts/compare.py out/baseline-oct out/demo
```
```bash
# 4. dashboard, http://localhost:8501
streamlit run dashboard/app.py
```
```bash
# afterwards: bring pc2 back
bash cluster/restart_worker.sh pc2
```

## If something goes wrong in a live demo

| Problem | Do this |
|---|---|
| Fewer than 3 workers on port 8080 | `bash cluster/stop_cluster.sh; bash cluster/start_cluster.sh` |
| pc2 does not answer | Open its Ubuntu window again (`wsl -d Ubuntu-24.04`), then restart the cluster |
| Addresses changed (other router) | Update the three lines in `/etc/hosts` on every machine |
| No time for the full month | Use `sample.csv` and compare with `out/baseline-sample` (less than a minute) |
| Nothing works | Play the recorded video |

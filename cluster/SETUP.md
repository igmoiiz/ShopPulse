# ShopPulse cluster setup (3 laptops, Spark standalone)

Topology (CLAUDE.md §4.1): **PC-1** runs the Spark master, the driver (`spark-submit`), a worker and the
dashboard; **PC-2** and **PC-3** run one worker each. Every laptop has the same user name, the repository at
`~/ShopPulse`, its venv at `~/ShopPulse/.venv` and the data at `/data/shoppulse/`.

Spark is the pip `pyspark` package from `requirements.txt` (no separate Spark download), so all nodes run
exactly the same version. `cluster/cluster.env` points `SPARK_HOME` at it and `SPARK_CONF_DIR` at `cluster/`.

## 1. Operating system and packages (every laptop)

Ubuntu 22.04 or 24.04 LTS (native or live USB with persistence; a VM only with a **bridged** network).

```bash
sudo apt update
sudo apt install -y openjdk-21-jdk-headless python3-venv git openssh-server curl
java -version            # must be 21 on every node
python3 --version        # must be the same minor version on every node
```
Every laptop needs the **same user name** (the one PC-1 already uses), so `$HOME` and every path are identical.
If a laptop has a different user: `sudo adduser <pc1-user-name>`, log in as that user and do everything below as them.

## 2. Network

1. Connect all three laptops to one **private** router (5 GHz Wi-Fi or Ethernet; a phone hotspot also
   works but is slower). Campus Wi-Fi often blocks laptop-to-laptop traffic.
2. Give each laptop a fixed address (router "DHCP reservation", or a static IP in Ubuntu settings).
   Find it with `hostname -I`.
3. Name each laptop after its role, so Spark advertises a name the others can resolve:
   ```bash
   sudo hostnamectl set-hostname pc2      # pc1 / pc2 / pc3
   ```
4. Add the names on **every** laptop:
   ```bash
   sudo nano /etc/hosts
   # add, with your real addresses:
   192.168.1.11 pc1
   192.168.1.12 pc2
   192.168.1.13 pc3
   ```
   Delete the `127.0.1.1 <old name>` line (and do not add `127.0.1.1 pc2`): Spark would then listen on localhost only.
5. Check: `ping -c 3 pc2` from PC-1, and so on.

## 3. Firewall

On a private network the simplest option is `sudo ufw disable` on all nodes (state this in the report).
Otherwise allow the fixed ports from `spark-env.sh` and `spark-defaults.conf` on every node:
```bash
sudo ufw allow from 192.168.1.0/24 to any port 7077,7078,8080,8081,4040,5201 proto tcp
sudo ufw allow from 192.168.1.0/24 to any port 40000:40014 proto tcp
sudo ufw allow from 192.168.1.0/24 to any port 22 proto tcp
```

## 4. Code and Python environment (every laptop)

```bash
git clone https://github.com/igmoiiz/ShopPulse.git ~/ShopPulse
cd ~/ShopPulse
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
source cluster/cluster.env && echo "$SPARK_HOME"   # .../site-packages/pyspark
```
Keep every node on the same Git commit (`git pull` on all three before a run).

## 5. Dataset (every laptop, same path)

```bash
sudo mkdir -p /data/shoppulse && sudo chown $USER /data/shoppulse
```
Make the weak-scaling subsets once on PC-1 (first 1/3 and 2/3 of the rows; 3/3 is the whole file):
```bash
python scripts/make_subsets.py --input /data/shoppulse/2019-Oct.csv --fraction 0.3333333 --out /data/shoppulse/subset_1of3.csv
python scripts/make_subsets.py --input /data/shoppulse/2019-Oct.csv --fraction 0.6666667 --out /data/shoppulse/subset_2of3.csv
ln -s 2019-Oct.csv /data/shoppulse/subset_3of3.csv     # 3/3 is the whole file: a link saves 5.7 GB
```
Copy `2019-Oct.csv`, `sample.csv` and the first two subsets from PC-1 (by USB or
`scp /data/shoppulse/{2019-Oct,sample,subset_1of3,subset_2of3}.csv pc2:/data/shoppulse/`), make the same
`subset_3of3.csv` link on each worker, then check that the copies are identical:
```bash
for h in pc1 pc2 pc3; do ssh $h "sha256sum /data/shoppulse/*.csv"; done
```
Each node reads the file from its own disk; no shared file system is needed.

## 6. Passwordless ssh from PC-1

`start_cluster.sh`, `stop_cluster.sh` and `kill_worker.sh` run commands on the workers over ssh.
```bash
ssh-keygen -t ed25519            # on PC-1, accept the defaults
for h in pc1 pc2 pc3; do ssh-copy-id $h; done
ssh pc2 hostname                 # must print pc2 without asking for a password
```

## 7. Record hardware and network (once)

```bash
cd ~/ShopPulse
for h in pc1 pc2 pc3; do ssh $h "bash ~/ShopPulse/cluster/hardware_info.sh $h"; done >> results/hardware.csv
ssh pc2 "~/ShopPulse/.venv/bin/python ~/ShopPulse/scripts/net_test.py server" &   # leave running
.venv/bin/python scripts/net_test.py client pc2 --mb 500                          # -> results/network.csv
```
Repeat the client against `pc3`, then stop the servers. Then set `SPARK_WORKER_CORES` and
`SPARK_WORKER_MEMORY` (`spark-env.sh`) and `spark.executor.cores` / `spark.executor.memory`
(`spark-defaults.conf`) from the **smallest** laptop: cores = its physical cores, worker memory ≈ 60% of its RAM.

## 8. Start, check, stop (PC-1)

```bash
bash cluster/start_cluster.sh             # master + 3 workers; waits until all are ALIVE
# http://pc1:8080 shows 3 workers; http://pc1:4040 shows a running job
bash cluster/stop_cluster.sh
```
`bash cluster/start_cluster.sh pc1 pc2` starts only two workers (scaling runs).
Master and worker logs: `~/ShopPulse/logs/daemons/` on each node.

## 9. Smoke test (PC-1)

```bash
source cluster/cluster.env
python -m baseline.baseline --input /data/shoppulse/sample.csv --out out/baseline-sample
spark-submit jobs/shoppulse.py --input /data/shoppulse/sample.csv --out out/smoke --run-id smoke --event-log
python scripts/compare.py out/baseline-sample out/smoke      # must print IDENTICAL
python scripts/parse_eventlog.py logs/<app id printed in the JSON line>
```
In the master UI the application must show executors on all three workers.

## 10. Fault-tolerance check (PC-1)

```bash
spark-submit jobs/shoppulse.py --input /data/shoppulse/2019-Oct.csv --out out/fault --run-id fault &
bash cluster/kill_worker.sh pc2 60        # after 60 s: kill -9 PC-2's worker and executor
wait
python scripts/compare.py out/baseline-oct out/fault          # must still print IDENTICAL
```
The application UI (http://pc1:4040, Stages tab) shows the failed tasks and the re-run stages: take screenshots.
After a kill, restart the cluster (`stop_cluster.sh`, `start_cluster.sh`) before the next timed run.
The benchmark runs (strong/weak scaling, repeated failure runs) are in `scripts/run_part3.sh`.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Worker does not appear in the master UI | `/etc/hosts` (step 2.3), firewall (step 3); read `logs/daemons/*Worker*.out` |
| `Initial job has not accepted any resources` | `spark.executor.memory` / `cores` larger than a worker offers (step 7) |
| `Python in worker has different version` | Different Python minor versions: same Ubuntu release on all nodes |
| `FileNotFoundException` for the CSV | The file is missing or at another path on one node (step 5) |

# ShopPulse

Scalable, fault-tolerant analysis of 5.7 GB of e-commerce click events (view → cart → purchase)
with Apache Spark on a 3-machine cluster, checked byte-for-byte against a sequential Python baseline.

CS-426 Parallel and Distributed Computing — Complex Computing Problem.

The full specification is in [CLAUDE.md](CLAUDE.md).

## Quick start

Requires Python 3.12+ (tested on 3.14) and Java 17 or 21 (tested on Temurin 21).

```bash
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt     # Linux/macOS: .venv/bin/python
.venv/Scripts/python -m pytest                              # baseline + Spark (local[2]) vs hand-computed answers
```

Put the Kaggle CSV files in `data/` (not in Git), then:

```bash
# Sequential baseline (pure Python)
python -m baseline.baseline --input data/2019-Oct.csv --out out/baseline

# Spark job
spark-submit --master "local[4]" jobs/shoppulse.py --input data/2019-Oct.csv --out out/local4 --run-id local4
```

Both print one JSON line with timings. On Windows set `PYSPARK_PYTHON` to the venv's `python.exe` before running Spark.

### Checking baseline vs Spark

```bash
python scripts/make_sample.py --input data/2019-Oct.csv --out data/sample.csv   # every 100th row (1%)
python scripts/compare.py out/baseline out/local4                              # prints IDENTICAL or the first differing line
```

`pytest` also runs `tests/test_equivalence.py` (baseline == Spark on `data/sample.csv`) when the sample exists.

### Benchmarking

```bash
python scripts/run_bench.py --impl baseline --input data/sample.csv --dataset sample
python scripts/run_bench.py --impl spark --master "local[4]" --input data/sample.csv --dataset sample
```

Each call does 1 warm-up + 5 timed runs and appends them to `results/timings.csv`. Part 1 profiling results: [results/part1_profiling.md](results/part1_profiling.md).

### Part 2 experiments (one node)

```bash
bash scripts/run_part2.sh     # thread scaling, partitioning, skew/salting, UDF vs built-in, race demo (~1.5 h, idle PC)
python scripts/plots.py       # medians -> results/part2_summary.csv, part2_threads.csv, results/plots/*.png
```

`run_part2.sh` can be re-run after an interruption: configurations already in `results/timings.csv` are skipped.
Each experiment can also be run alone, e.g. `spark-submit --master "local[4]" jobs/experiments/skew_salting.py --input data/subset_10pct.csv --out out/skew --salt 16`.
Progress report: [report/part2/CCP_Part2_Progress_Report.pdf](report/part2/CCP_Part2_Progress_Report.pdf).

### Part 3: cluster and dashboard

- Cluster setup, step by step: [cluster/SETUP.md](cluster/SETUP.md) (Spark standalone from the venv's `pyspark`). Nodes used: pc1 Ubuntu laptop, pc2 Windows 11 laptop with WSL2,
  pc3 one Hyper-V VM on a Windows 10 PC ([cluster/create_pc3_vm.ps1](cluster/create_pc3_vm.ps1)).
- All cluster benchmarks (strong and weak scaling, worker-kill runs), on PC-1:
  ```bash
  source cluster/cluster.env
  bash scripts/run_part3.sh
  python scripts/parse_eventlog.py logs/<app id> --csv results/eventlog.csv   # compute vs shuffle time
  ```
- Analysis and charts: `python scripts/part3_analysis.py`. Final report: [report/part3/CCP_Part3_Final_Report.pdf](report/part3/CCP_Part3_Final_Report.pdf).
- LAN test: `python scripts/net_test.py server` on PC-2, `python scripts/net_test.py client pc2` on PC-1.
- Dashboard: `streamlit run dashboard/app.py` (http://localhost:8501): business results of any folder in `out/`
  with the IDENTICAL check against a baseline output, and all performance results.

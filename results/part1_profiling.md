# Part 1 profiling (build step 4)

All numbers below were produced by the scripts in this repository on 2026-12-04; raw rows are in
[timings.csv](timings.csv), hardware in [hardware.csv](hardware.csv).
Each configuration: 1 untimed warm-up + 5 timed runs; the **median** is reported.

## Setup
- Machine: `dev-pc` — Xeon E3-1270 v3 (4 cores / 8 threads), 31.8 GB RAM, data on a SATA HDD, Windows 10, High performance plan.
- Dataset: `data/sample.csv` = every 100th row of `2019-Oct.csv` → 424,488 rows (56.7 MB), covering 1–31 Oct.
- Software: Python 3.14.3, PySpark 4.3.0, Java 21 (Temurin). Spark: `spark.sql.shuffle.partitions = 48`, AQE off, hash session partitioning.
- Spark times are measured inside the job, so they **exclude** JVM / SparkSession start-up.

## Commands
```bash
python scripts/run_bench.py --impl baseline       --input data/sample.csv --dataset sample
python scripts/run_bench.py --impl baseline-parse --input data/sample.csv --dataset sample
python scripts/run_bench.py --impl spark --master "local[1]" --input data/sample.csv --dataset sample
python scripts/duplicate_rate.py --input data/2019-Oct.csv --rows 424488
```

## Results (median of 5, seconds)

| Run | total | read + parse | aggregate / analyses | driver write |
|---|---|---|---|---|
| Baseline (full) | 4.724 | — | 4.468 (one pass: read + parse + aggregate) | 0.256 |
| Baseline `--parse-only` | 2.423 | 2.423 | — | — |
| Spark `local[1]` | 28.468 | 8.918 | 19.501 | 0.141 |

Derived from the medians above:
- Baseline: parsing ≈ 2.42 s of the 4.47 s pass (≈ 54%); aggregation ≈ 2.05 s (≈ 46%).
- Spark `local[1]` is ≈ 6.0× **slower** than the baseline on this small input.

## Observations (to discuss in the Part 1 report)
- The sample is too small to show Spark's per-row cost: with 1 core, 48 shuffle partitions and
  9 separate collect jobs, fixed per-task / per-stage overhead dominates. Extrapolating Spark
  time from this sample to the full file would be misleading; Part 1 predictions should use a
  larger subset (e.g. 10% of the file) or the full file. TODO(verify): run that before 7 Dec.
- Driver-side sort + write is small (0.141 s of 28.5 s for Spark), but collect + scheduling of
  the result jobs is also serial and is not yet separated out (needs event logs, §10.4).
- Duplicate rows: 265 of the first 424,488 contiguous rows of `2019-Oct.csv` (0.062%) are exact
  duplicates of an earlier row in that block (kept, per §2.4).
- The every-100th sample thins each session to ~1% of its events, so no bot sessions appear
  at the default thresholds; bot thresholds must be calibrated on the full file.

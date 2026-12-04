# ShopPulse

Scalable, fault-tolerant analysis of ~9 GB of e-commerce click events (view → cart → purchase)
with Apache Spark on a 3-laptop cluster, checked byte-for-byte against a sequential Python baseline.

CS-426 Parallel and Distributed Computing — Complex Computing Problem.

The full specification is in [CLAUDE.md](CLAUDE.md). Quick start instructions are added as each build step lands.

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

# ShopPulse

Scalable, fault-tolerant analysis of ~9 GB of e-commerce click events (view → cart → purchase)
with Apache Spark on a 3-laptop cluster, checked byte-for-byte against a sequential Python baseline.

CS-426 Parallel and Distributed Computing — Complex Computing Problem.

The full specification is in [CLAUDE.md](CLAUDE.md). Quick start instructions are added as each build step lands.

## Quick start (build step 1: baseline)

Requires Python 3.12+ (tested on 3.14).

```bash
pip install -r requirements.txt
python -m pytest                       # baseline vs hand-computed answers on tests/data/tiny.csv
python -m baseline.baseline --input data/2019-Oct.csv --out out/baseline
```

The baseline prints one JSON line with timings. Use `--parse-only` to time reading and parsing alone.
The dataset is not in Git; put the Kaggle CSV files in `data/`.

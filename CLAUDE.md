# CLAUDE.md — ShopPulse

> Project context and build specification for Claude Code.
> Read this file fully before writing or changing any code in this repository.

---

## 0. Rules for Claude Code (read first)

1. **Simplicity over cleverness.** Every member must explain every line in an individual viva. Prefer short, readable functions, clear names and comments explaining *why*. No metaprogramming, no unnecessary classes, no extra frameworks.
2. **No new dependencies** beyond those listed in §9 without asking. Every library used must be acknowledged in the report.
3. **Never fabricate results.** Never write timing numbers, speedups, row counts or dataset facts into code, docs or reports unless they were produced by running the scripts. Copied or fabricated results are academic misconduct under the course rules. Use placeholders like `<MEASURE>` where a number is still unknown.
4. **The baseline stays independent of Spark.** `baseline/` must use only the Python standard library. It is the correctness reference.
5. **Outputs must be byte-comparable.** Every analysis writes a sorted CSV with integer-only columns in a fixed format (§7). Rates and percentages are computed only in the dashboard/report, never in the compared files.
6. **Same logic, two implementations.** Any change to an analysis definition (§5) must be applied to the baseline, the Spark job and the tests together.
7. **Small commits.** Commit after each working step with a clear message; Git history is graded in Part 3.
8. **Verify before claiming done.** Run `pytest` and the comparison script (§7.3) before saying a task is finished.
9. **Mark unverified facts** with `TODO(verify)`.

---

## 1. Project Summary

**ShopPulse** turns a multi-GB log of online-shop customer events (view → cart → purchase) into business answers — conversion funnel, cart abandonment, sales trends, top sellers, viewed-but-never-bought products and bot sessions — using **Apache Spark on a 3-laptop cluster**. It keeps running correctly when one laptop is killed mid-job.

One-line pitch: *5.7 GB (42 M events) of shopping clicks → business answers in minutes instead of hours, on 3 ordinary laptops, surviving the loss of one.*

### 1.1 Course context

- Course: Parallel and Distributed Computing (CS-426), BSCS-VII — Complex Computing Problem (CCP), open-ended project.
- Scenario title: *Scalable and Fault-Tolerant Data Processing on a Commodity Cluster.*
- Chosen domain: **A — Retail / POS analytics** (brief's example: "Sales trends and frequently bought product sets over millions of transactions"; typical conflict: "Partition independence vs. globally correct results").
- Group: at most 3 members. Viva is individual.

### 1.2 Mandatory constraints (from the brief) and how ShopPulse meets them

| Constraint | ShopPulse |
|---|---|
| Dataset ≥ 1 GB or ≥ 10M records, public or generated | Kaggle "eCommerce behavior data from multi category store": `2019-Oct.csv` = 5.67 GB, 42,448,764 events (primary) |
| Sequential baseline for correctness and speedup | `baseline/` — pure Python, single core |
| Shared-memory parallelism within a node (OpenMP, Pthreads, Java concurrency **or equivalent**) | Spark local mode `local[n]`: n JVM task threads sharing one machine's memory. **TODO(verify): confirm with instructor at Part 1 design review (by 7 Dec 2026) that this counts as "equivalent".** Fallback if not: the `threading` race/lock demo in §8.3 plus a `multiprocessing` version of the baseline. |
| Distributed execution on ≥ 3 nodes (MPI, gRPC, sockets or **Apache Spark**) | Spark standalone cluster on 3 physical laptops |
| Fault tolerance: worker stopped mid-run, job still finishes correctly | Spark task re-execution + lineage recomputation; demonstrated by killing a worker live |
| Parallel output matches sequential output (exactly or justified tolerance) | **Exact**: integer counts, prices as integer cents, sorted CSV + `diff` |
| Measurable performance targets set in Part 1 | §11 |

---

## 2. Dataset

### 2.1 Source

- **Kaggle:** "eCommerce behavior data from multi category store" (author: mkechinov)
  https://www.kaggle.com/datasets/mkechinov/ecommerce-behavior-data-from-multi-category-store
- Downloaded Kaggle `archive.zip` (4.61 GB) contains two files (measured 2026-12-04 with `ls -l` and `wc -l`; data rows = lines − 1 header):

  | File | Size | Data rows |
  |---|---|---|
  | `2019-Oct.csv` | 5,668,612,855 bytes (5.67 GB) | 42,448,764 |
  | `2019-Nov.csv` | 9,006,762,395 bytes (9.01 GB) | 67,501,979 |

- Both files: LF line endings, header identical to `config.HEADER`, `event_time` like `2019-10-01 00:00:00 UTC`.
- **TODO(verify): licence** on the Kaggle page; quote it in the report.

### 2.2 Which files to use

- **Primary dataset:** one month file (e.g. `2019-Oct.csv`), provided it is ≥ 1 GB (expected). Keeps baseline runtime and memory manageable.
- **Weak-scaling datasets:** row-prefix subsets created by `scripts/make_subsets.py` (§10.3).
- **Dev sample:** every 100th row (1%) of `2019-Oct.csv` → `data/sample.csv` for development and profiling. Every-N-th (not a prefix) so the sample covers the whole month; a 1% prefix covers only ~10 hours of 1 October. Side effect: sessions are thinned to ~1% of their events, so the sample cannot be used to calibrate per-session rules (bot thresholds) — use the full file for that.

### 2.3 Schema

| Column | Type | Example | Notes |
|---|---|---|---|
| `event_time` | string | `2019-10-01 00:00:00 UTC` | Parsed by **substring**, not timezone conversion (exactness, §7) |
| `event_type` | string | `view` / `cart` / `purchase` (some months also `remove_from_cart`) | |
| `product_id` | int | `44600062` | |
| `category_id` | long | `2103807459595387724` | |
| `category_code` | string, nullable | `electronics.smartphone` | Null → `"unknown"` |
| `brand` | string, nullable | `samsung` | Null → `"unknown"` |
| `price` | decimal string | `35.79` | Converted to integer **cents** |
| `user_id` | int | `541312140` | |
| `user_session` | string (UUID), nullable | `72d76fde-8bb3-4e00-8c23-a032dfed738c` | Null → row excluded from session analyses only |

### 2.4 Data-quality policy

- The source contains fully duplicated rows (per the YDB page above). **Policy: keep duplicates** (no dedupe) in both baseline and Spark, so both see identical input. Measure the duplicate rate on the sample and state it as a limitation. (Rationale: exact dedupe of a multi-GB file in the pure-Python baseline would need a huge in-memory set.)
- Malformed rows (wrong column count, unparsable price): skip and **count** them in both implementations; the counts must match.
- Data stays out of Git (`data/` is git-ignored). `scripts/download_data.md` documents how to fetch it.

---

## 3. Problem Definition

**Problem:** the store's single-PC script takes hours to process the event log; results arrive too late to act on, and a crash means starting again.

**Inputs:** one or more event CSV files (§2.3).

**Outputs:** six result tables (§5) as sorted CSVs, plus timing CSVs, plus a dashboard.

**Assumptions:**
- Each node holds an identical copy of the input at the same absolute path (no HDFS).
- At most one worker fails per run. The driver/master (PC-1) is assumed not to fail.
- Clocks need not be synchronised across nodes.

---

## 4. Architecture

### 4.1 Cluster topology (Part 3)

```
                ┌──────────────────────────────────────────────┐
                │ PC-1                                         │
                │  Spark Master  (spark://pc1:7077, UI :8080)  │
                │  Driver: spark-submit jobs/shoppulse.py      │
                │          (app UI :4040, event logs on disk)  │
                │  Spark Worker  (executor, N cores)           │
                │  Streamlit dashboard (:8501)                 │
                └───────────────┬──────────────────────────────┘
                                │ LAN (private hotspot/router)
             ┌──────────────────┴───────────────────┐
     ┌───────▼─────────────────┐       ┌────────────▼────────────┐
     │ PC-2                    │       │ PC-3                    │
     │  Spark Worker           │       │  Spark Worker           │
     │  executor, N cores      │       │  executor, N cores      │
     └─────────────────────────┘       └─────────────────────────┘
  Every node: /data/shoppulse/<file>.csv  (identical copy, same path)
```

### 4.2 Two levels of parallelism

| Level | Where | Mechanism |
|---|---|---|
| Distributed (inter-node) | Across PC-1..PC-3 | Spark scheduler sends tasks (one per partition) to executors on each worker |
| Shared memory (intra-node) | Inside each executor | Executor runs `spark.executor.cores` task threads in parallel in one JVM |
| Part 2 single-node | One machine | `--master local[n]`, n = 1, 2, 4, 8 |

### 4.3 Data flow of one job run

```
CSV files ──read (file splits = input partitions)──► parse & clean (narrow, no shuffle)
   │                                                     │ cache cleaned DataFrame
   │                                                     ▼
   │   ┌──────────────── groupBy(category, event_type) ── shuffle ──► funnel.csv
   │   ├──────────────── groupBy(date, hour) ───────────── shuffle ──► trends.csv
   │   ├──────────────── groupBy(product) ──────────────── shuffle ──► top_products.csv / viewed_not_bought.csv
   │   └── repartition(user_session) ── per-session aggregates ── shuffle ──► abandonment.csv / bots.csv
   ▼
small result tables collected to the driver → sorted → written as CSV (§7.1)
```

### 4.4 Key design decisions

| Decision | Choice | Reason |
|---|---|---|
| Engine | Apache Spark (PySpark, DataFrame API) | Allowed by the brief; built-in shuffle, scheduling and lineage-based fault tolerance |
| Storage | Local copy on every node, same path | Simpler than HDFS; brief allows; trade-off: no data-locality scheduling, disk cost × nodes |
| Session analyses partitioning | Hash partition by `user_session` | All events of a session meet in one partition → correct per-session results; avoids splitting sessions at partition boundaries |
| Exactness | Integer counts, integer cents, substring time parsing | Results independent of partitioning/order → exact `diff` |
| Result writing | Collect small aggregates to driver, sort, write one CSV | Deterministic single file; result tables are small |
| Fault tolerance | Spark task retry + lineage recomputation | Allowed recovery method ("task reassignment"); measured live |
| Adaptive Query Execution (AQE) | **Disabled** for controlled experiments (`spark.sql.adaptive.enabled=false`), enabled in one comparison run | AQE changes partitioning/skew handling automatically and would hide the effects being measured |

### 4.5 Candidate designs (Part 1 comparison)

| Criterion | A. Hand-written MPI master/worker | B. Spark DataFrames, partition by session ✅ | C. Spark, partition by time |
|---|---|---|---|
| Fault tolerance | Standard MPI aborts the job when a process fails (stated in the brief) | Task retry + lineage | Same as B |
| Session correctness | Must implement shuffle by hand | Shuffle by session key | Sessions crossing time-partition boundaries need extra merge logic |
| Load balance | Manual | Many partitions, dynamic task scheduling | Balanced by time, but session merge adds cost |
| Effort | High | Low–medium | Medium |
| Decision | Rejected | **Selected** | Rejected (boundary problem) |

---

## 5. Analyses (exact definitions)

All analyses operate on the **cleaned** dataset (§6.2). Every output column in the compared CSVs is a string key or an integer.

### 5.1 Funnel — `funnel.csv`
- Key: `category_code` (null → `unknown`), `event_type`
- Values: `events` (row count), `revenue_cents` (sum of `price_cents` where `event_type = purchase`, else 0)
- Columns: `category_code,event_type,events,revenue_cents`
- Dashboard derives view→cart→purchase conversion %.

### 5.2 Brand funnel — `brand_funnel.csv`
- Same as 5.1 keyed by `brand` (null → `unknown`).
- Columns: `brand,event_type,events,revenue_cents`

### 5.3 Sales trends — `trends.csv`
- Key: `date` = `event_time[0:10]`, `hour` = `event_time[11:13]` (string substring; no timezone conversion)
- Values: `views`, `carts`, `purchases`, `revenue_cents`
- Columns: `date,hour,views,carts,purchases,revenue_cents`
- Day-of-week is derived in the dashboard from `date`.

### 5.4 Product stats — `products.csv`
- Key: `product_id`
- Values: `views`, `carts`, `purchases`, `revenue_cents`
- Columns: `product_id,views,carts,purchases,revenue_cents`
- Dashboard derives: top sellers (by revenue), **viewed-but-never-bought** (`views ≥ 1000 and purchases = 0` — threshold in `config.py`).

### 5.5 Cart abandonment — `abandonment.csv`
- Only rows with non-null `user_session`.
- Per session: `has_cart` = any `cart` event; `has_purchase` = any `purchase` event.
- **Abandoned session** = `has_cart and not has_purchase`.
- **Abandoned product** = a `product_id` with a `cart` event inside an abandoned session.
- Key: `product_id`; value: `abandoned_sessions` (number of distinct abandoned sessions in which the product was carted).
- Columns: `product_id,abandoned_sessions`
- Plus a one-row summary `abandonment_summary.csv`: `sessions,cart_sessions,abandoned_sessions`.

### 5.6 Bot sessions — `bots.csv`
- Only rows with non-null `user_session`.
- Per session: `events`, `views`, `first_ts`, `last_ts` (timestamps as integer seconds since epoch, parsed from the `YYYY-MM-DD HH:MM:SS` part; both implementations use the same UTC integer conversion).
- `duration_s = last_ts - first_ts`.
- **Bot session** = `views >= BOT_MIN_VIEWS` and `views * 60 >= BOT_VIEWS_PER_MIN * max(60, duration_s)` (thresholds in `config.py`; defaults `BOT_MIN_VIEWS = 300`, `BOT_VIEWS_PER_MIN = 30`, to be justified in Part 1).
  - Meaning: "at least `BOT_VIEWS_PER_MIN` views per minute, counting sessions shorter than one minute as one minute", multiplied out so there is **no division**. (In Spark `/` returns a double, which could make Spark and the baseline disagree at the boundary.)
- Columns: `user_session,user_id,events,views,duration_s`
  (`user_id` = the minimum `user_id` seen in the session, for determinism).

### 5.7 Run summary — `summary.csv`
- `rows_read,rows_malformed,rows_clean,rows_no_session`
- Must match between baseline and Spark.

---

## 6. Implementation Specification

### 6.1 Repository layout

```
ShopPulse/
├── CLAUDE.md                  # this file
├── README.md                  # human-facing quick start (generated from this spec)
├── config.py                  # all constants: thresholds, paths, column names
├── requirements.txt           # pinned versions (§9)
├── baseline/
│   ├── __init__.py
│   ├── parse.py               # line splitting, validation, cleaning (stdlib re + decimal)
│   └── baseline.py            # sequential implementation of all analyses (§5)
├── jobs/
│   ├── __init__.py
│   ├── common.py              # SparkSession builder, read+clean, writers
│   ├── analyses.py            # one function per analysis, DataFrame API only
│   ├── shoppulse.py           # main entry: spark-submit target, timing, output
│   └── experiments/
│       ├── race_demo.py       # wrong driver-variable counter vs accumulator (§8.3)
│       ├── udf_vs_builtin.py  # Python UDF vs built-in functions (§8.4)
│       ├── skew_salting.py    # hot-key skew before/after salting (§8.5)
│       └── partitioning.py    # partitioning strategies (§8.2)
├── scripts/
│   ├── download_data.md       # how to get the Kaggle files
│   ├── make_sample.py         # every 100th row → data/sample.csv
│   ├── make_subsets.py        # weak-scaling subsets
│   ├── compare.py             # byte-compare baseline vs Spark output dirs (§7.3)
│   ├── run_bench.py           # repeated runs → results/timings.csv (§10)
│   ├── parse_eventlog.py      # compute vs shuffle time from Spark event logs (§10.4)
│   ├── metrics.py             # speedup, efficiency, Karp–Flatt, Amdahl, Gustafson
│   └── plots.py               # matplotlib charts from results/*.csv
├── cluster/
│   ├── SETUP.md               # step-by-step cluster setup (§12)
│   ├── spark-defaults.conf    # pinned Spark settings
│   ├── spark-env.sh           # SPARK_MASTER_HOST, ports
│   ├── start_cluster.sh       # start master + workers
│   ├── stop_cluster.sh
│   └── kill_worker.sh         # fault-injection helper (§8.6)
├── dashboard/
│   └── app.py                 # Streamlit dashboard (§13)
├── tests/
│   ├── data/tiny.csv          # ~30 hand-written rows with known answers
│   ├── expected/              # hand-computed expected outputs for tiny.csv
│   ├── test_baseline.py       # baseline == expected
│   ├── test_spark.py          # Spark (local[2]) == expected
│   └── test_equivalence.py    # baseline == Spark on data/sample.csv
├── data/                      # git-ignored: raw CSVs, sample, subsets
├── out/                       # git-ignored: analysis outputs per run
├── results/                   # COMMITTED: raw timing CSVs, plots
├── logs/                      # git-ignored: Spark event logs
└── report/                    # Part 1/2/3 report sources and PDFs
```

### 6.2 Parsing and cleaning (identical in both implementations)

**Reading lines (same in both).** The input is read as plain text lines and each line is split on `,` (no CSV quote handling). A line exactly equal to the header is skipped and not counted. Every other line counts towards `rows_read` (including blank lines).
- Why: Spark's CSV reader silently pads short rows with nulls and drops extra columns, while Python's `csv` module does not, so malformed-row counts would differ. Splitting raw lines on `,` behaves identically in both. A quoted field containing a comma therefore gives more than 9 fields and is malformed in both.
- Spark: `spark.read.text(path)` → `F.split("value", ",", -1)` → keep rows with `F.size(...) == 9`. Baseline: `line.rstrip("\n").split(",")`.
- All validation patterns live in `config.py` and are used by both implementations (`[0-9]`, never `\d`, because Python's `\d` also matches non-ASCII digits).

For each data row (a row failing any check is malformed: skipped and counted in `rows_malformed`):
1. If the field count ≠ 9 → malformed.
2. `price` must match `PRICE_RE` = `^[0-9]{1,10}([.][0-9]{1,2})?$`; then `price_cents = int(Decimal(price) * 100)`.
   - Spark: validate with `rlike`, then `F.col("price").cast("decimal(12,2)") * 100` → `cast("long")`. Never multiply a float.
   - `product_id` and `user_id` must match `ID_RE` = `^[0-9]{1,18}$` (fits in a 64-bit long) and are converted to integers.
   - `event_time` must match `TIME_RE` = `^[0-9]{4}-[0-9]{2}-[0-9]{2} ([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]` and be a real calendar date (e.g. month 13 → malformed). Baseline: `time.strptime` raises `ValueError`. Spark: `F.try_to_timestamp` returns null (safe with ANSI mode on).
3. `category_code` null/empty → `"unknown"`; `brand` null/empty → `"unknown"`.
4. `event_type` kept as-is (lowercase); unknown types counted in funnel tables like any other.
5. `date = event_time[0:10]`, `hour = event_time[11:13]`, `ts = epoch seconds of event_time[0:19]` interpreted as UTC.
   - Spark: `F.unix_timestamp(F.substring("event_time", 1, 19), "yyyy-MM-dd HH:mm:ss")` with `spark.sql.session.timeZone=UTC`.
   - Baseline: `calendar.timegm(time.strptime(date, "%Y-%m-%d"))` (cached per date) + `hh*3600 + mm*60 + ss` — same result as parsing all 19 characters, but much faster.
6. `user_session` null/empty → kept for non-session analyses; excluded from §5.5–5.6 and counted in `rows_no_session`.

Spark never uses `inferSchema` (slow, and types could differ from the baseline); every field starts as a string from the line split above.

### 6.3 Baseline (`baseline/baseline.py`)

- Pure stdlib: `re`, `decimal`, `calendar`, `time`, `json`, `argparse`, `pathlib`.
- Single pass over the file, updating dictionaries for every analysis.
- Session state: `dict[session] -> small list/tuple` of (`has_cart`, `has_purchase`, `events`, `views`, `first_ts`, `last_ts`, `min_user_id`) plus `dict[session] -> set(carted product_ids)`.
- Bot thresholds can be overridden on the CLI (`--bot-min-views`, `--bot-views-per-min`) so `tiny.csv` can contain a bot session.
- A `(date, hour)` row appears in `trends.csv` whenever any clean row has that key, even if all its counts are 0 (same as Spark `groupBy`).
- Carted-product sets are only created for sessions that actually have a `cart` event, to save memory.
- **Memory warning:** session dictionaries for one month can need several GB of RAM. Before the full run, measure peak memory on the 1% sample and a 10% subset and extrapolate; then run the full file on the 32 GB machine. Report its peak memory (`/usr/bin/time -v` on Linux). If it would not fit, run the baseline on the largest subset that fits and state this.
- CLI: `python -m baseline.baseline --input data/2019-Oct.csv --out out/baseline/`
- Prints total wall time and per-phase time (read/parse vs aggregation) for profiling.

### 6.4 Spark job (`jobs/shoppulse.py`)

- CLI: `spark-submit [--master ...] jobs/shoppulse.py --input <path> --out <dir> --run-id <id> [--partitions N] [--session-partitioning hash|none|range] [--salt K]`
- Steps:
  1. Build SparkSession (`jobs/common.py`) with settings from §6.5.
  2. Read with explicit schema; clean (§6.2) using **built-in functions only** (no Python UDFs in the main job).
  3. `cache()` the cleaned DataFrame; trigger with `count()` (this also yields `rows_clean`).
  4. Run analyses §5.1–5.7; each is a function in `jobs/analyses.py` returning a DataFrame.
  5. Collect each result (`.collect()`; results are small), sort in Python by key, write CSV via `jobs/common.write_sorted_csv`.
  6. Measure wall time with `time.perf_counter()` around the whole run and around each analysis; print one JSON line with timings (consumed by `run_bench.py`).
- Session analyses: `df_sess = df.where(session not null).repartition(N, "user_session")` when `--session-partitioning hash`; cache `df_sess` and reuse for §5.5 and §5.6.

### 6.5 Spark settings (`cluster/spark-defaults.conf` and SparkSession builder)

| Setting | Value | Why |
|---|---|---|
| `spark.sql.session.timeZone` | `UTC` | Deterministic time parsing |
| `spark.sql.adaptive.enabled` | `false` (experiments), `true` (one comparison) | Controlled partitioning/skew measurements |
| `spark.sql.shuffle.partitions` | 48 default; swept in §8.2 | ~2–4× total cores |
| `spark.executor.cores` | physical cores of the smallest laptop | Equal executors |
| `spark.executor.memory` | ~50–60% of laptop RAM (e.g. `4g` on 8 GB) | Leave room for OS + Python workers |
| `spark.driver.memory` | `2g` | Results collected are small |
| `spark.eventLog.enabled` | `true` on the Linux cluster (`--event-log`); off by default because on Windows it needs Hadoop's `winutils.exe` | Post-run analysis (§10.4). Every run also records the same per-stage totals from Spark's REST API (`jobs/common.stage_metrics`) |
| `spark.eventLog.dir` | `file:///home/<user>/ShopPulse/logs` | |
| `spark.task.maxFailures` | `4` (default) | Retries for fault tolerance |
| `spark.speculation` | `false` default; one experiment with `true` | Straggler mitigation discussion |
| `spark.driver.port`, `spark.blockManager.port` | fixed (e.g. 40000, 40010) | Firewall rules (§12) |

### 6.6 Output writer

`write_sorted_csv(rows, header, path)`:
- `rows` = list of tuples with the key columns first; sorted with Python's `sorted()` (keys are unique, so this sorts by key); integers formatted with `str(int)`; strings written as-is; fields joined with `,` (no quoting); `\n` line endings (file opened with `newline=""`); header first; UTF-8.
- No quoting is needed: every string field came from splitting a line on `,`, so it can never contain `,` or a newline.
- Baseline and Spark both call an equivalent function → identical bytes.

---

## 7. Correctness

### 7.1 Why exact equality is achievable
- Counts are integers; sums of integer cents are integers. Integer addition is associative and commutative, so partitioning, task order and task re-execution cannot change results.
- No floating point in compared outputs. Time parsed by substring/UTC.
- Deterministic tie-breaking (`min(user_id)`, sorted output).

### 7.2 Test levels
| Test | Data | Check |
|---|---|---|
| `test_baseline.py` | `tests/data/tiny.csv` (~30 rows incl. nulls, malformed rows, a bot-like session, an abandoned cart) | Equals hand-computed `tests/expected/` |
| `test_spark.py` | same tiny file, `local[2]` | Equals `tests/expected/` |
| `test_equivalence.py` | `data/sample.csv` (1%) | Baseline output dir == Spark output dir, byte for byte |
| Full-run check | Full file, cluster | `python scripts/compare.py out/baseline out/<run_id>` → "IDENTICAL" |
| Fault run check | Full file, cluster, one worker killed | Same comparison → "IDENTICAL" |

### 7.3 `scripts/compare.py`
- Compares every CSV in two directories byte-for-byte; prints `IDENTICAL` or the first differing line per file; exit code 0/1.

---

## 8. Part 2 Experiments (single node, `local[n]`)

### 8.1 Thread scaling
- `--master local[1|2|4|8]`; state physical cores and logical threads.
- 5 repeats each, median. Speedup vs **baseline** and vs `local[1]`; efficiency.
- Explain where scaling stops: physical core count, serial parts (driver collect/sort/write, CSV header handling), disk/memory bandwidth, JVM↔Python overhead.

### 8.2 Partitioning strategies (`jobs/experiments/partitioning.py`)
| Strategy | Description |
|---|---|
| None | Session analyses rely on the implicit shuffle of `groupBy("user_session")` |
| Hash | `repartition(N, "user_session")` once, cache, reuse for both session analyses |
| Range | `repartitionByRange(N, "user_session")` |
| Partition-count sweep | `spark.sql.shuffle.partitions` ∈ {8, 24, 48, 96, 200, 400} |
Report time and task-duration spread (max/median task time) per strategy.

### 8.3 Shared-state bug and fix (`jobs/experiments/race_demo.py`)
- **Wrong:** count purchase events by incrementing a driver-side Python variable inside `rdd.foreach` (each task updates its own copy; the driver's value is wrong — stays 0 or fails).
- **Right:** `sc.accumulator(0)` updated in `foreach`, read on the driver after the action; compare with `df.where(purchase).count()`.
- Also discuss: accumulator updates in transformations may be applied more than once on task retry → only trust accumulators updated inside actions.
- **TODO(verify): if the instructor requires a true thread-level race, add a 20-line Python `threading` demo (shared counter without/with `threading.Lock`).**

### 8.4 Performance problem: Python UDF vs built-in (`jobs/experiments/udf_vs_builtin.py`)
- **Before:** cleaning step (price → cents, hour extraction) implemented as Python UDFs.
- **After:** same logic with built-in Spark functions (§6.2).
- Measure at local[1..8]; explain row serialisation between the JVM and Python worker processes.

### 8.5 Load imbalance: skew and salting (`jobs/experiments/skew_salting.py`)
- Hot keys: dominant `category_code` values (incl. `unknown`) and very long bot sessions.
- **Before:** `groupBy(category_code, event_type)` with AQE off → one huge task.
- **After:** add `salt = pmod(hash(user_session), K)`, aggregate by (key, salt), then re-aggregate by key. Results identical (integer sums).
- Report max/median task time and total time; K ∈ {1, 4, 16}.
- One run with AQE on for comparison.

### 8.6 Fault tolerance (Part 3, `cluster/kill_worker.sh`)
- During a cluster run, at ~50% of the session-analysis stage, kill PC-2's executor/worker JVM (`kill -9 <pid>` or `$SPARK_HOME/sbin/stop-worker.sh` — record which).
- Expected: lost tasks rescheduled on PC-1/PC-3; lost shuffle output on PC-2 → fetch failure → parent stage partially recomputed from lineage.
- Measure: `recovery_overhead = T_with_failure − T_without_failure` (median of 5 each).
- Verify output with `compare.py` → IDENTICAL.
- Capture Spark UI screenshots of failed/retried tasks for the report.

---

## 9. Technology Stack (pin exact versions in `requirements.txt` and `cluster/SETUP.md`)

| Component | Version guidance |
|---|---|
| OS | Ubuntu 22.04 or 24.04 LTS on every node (native, live USB with persistence, or one bridged-network VM per laptop) |
| Java | OpenJDK 17 (same on all nodes). **TODO(verify) against the Spark version's documented Java support.** |
| Spark | One pinned 3.5.x or 4.x release, identical on all nodes |
| Python | Same minor version on all nodes (PySpark requires driver/worker Python versions to match) |
| PySpark (pip) | Exactly the same version as the Spark install |
| pytest | Tests |
| pandas | Dashboard and metrics only (not in baseline, not in jobs) |
| matplotlib | Plots |
| streamlit | Dashboard |
| Git | Version control; remote on GitHub/GitLab |

Not used (and why): Hadoop/HDFS (local copies suffice), MPI (aborts on failure), CUDA (optional in brief, no benefit), hand-written MapReduce engine (out of scope by team decision).

---

## 10. Benchmarking

### 10.1 Rules
- 5 repeats per configuration; report the **median**.
- One untimed warm-up run per configuration (OS page cache + JVM warm-up); state this.
- Laptops on mains power, performance power mode, no other heavy programs.
- Record hardware of every node: CPU model, physical cores, threads, RAM, disk type → `results/hardware.csv`.

### 10.2 `scripts/run_bench.py`
- Takes a config list (master URL, cores, partitions, strategy, dataset, failure flag), runs `spark-submit` (or the baseline) N times, parses the JSON timing line, appends to `results/timings.csv`.

### 10.3 Datasets for scaling
| Experiment | Data |
|---|---|
| Strong scaling | Full primary file on 1, 2, 3 workers |
| Weak scaling | `subset_1x` on 1 worker, `subset_2x` on 2, `subset_3x` on 3, where `subset_kx` = first k/3 of the file's rows (`scripts/make_subsets.py`) |

### 10.4 Compute vs communication (`scripts/parse_eventlog.py`)
- Parse Spark event logs (JSON lines), from `SparkListenerTaskEnd` task metrics sum: executor run time, shuffle fetch wait time, shuffle write time, shuffle bytes read/written. **TODO(verify): exact JSON field names for the pinned Spark version.**
- Report per run: `compute_s`, `shuffle_read_wait_s`, `shuffle_write_s`, `shuffle_bytes`.

### 10.5 `results/timings.csv` schema
```
run_id,part,impl,master,nodes,cores_per_node,total_cores,strategy,partitions,salt,aqe,dataset,rows,repeat,total_s,read_clean_s,analyses_s,write_s,compute_s,shuffle_wait_s,shuffle_write_s,shuffle_bytes,failure,recovery_s,compare_ok,peak_mem_mb,app_id,experiment,task_skew,shuffle_skew
```
`experiment`: main | partitioning | skew | udf. `task_skew`: max ÷ median task time in the stage with the most task time (1.0 = perfectly balanced). `shuffle_skew`: the same ratio in the stage that reads the most shuffle data, where key skew appears (added 6 Dec 2026; empty for earlier runs).
`peak_mem_mb`: baseline peak resident memory (`baseline/memory.py`). `app_id`: Spark application id = event-log file name in `logs/`.

---

## 11. Performance Models and Targets

### 11.1 Formulas (`scripts/metrics.py`)
- Speedup `S(p) = T1 / Tp`; efficiency `E(p) = S(p) / p`
- Amdahl: `S(p) = 1 / (f + (1 - f) / p)`
- Gustafson: `S(p) = p - f * (p - 1)`
- Karp–Flatt: `e = (1/S - 1/p) / (1 - 1/p)` — rising `e` with `p` ⇒ growing overhead (shuffle, scheduling, imbalance).
- Communication model per shuffle: `T_shuffle ≈ n_blocks * α + B * β` (α: per-block latency, β: 1/bandwidth, measured on the LAN with a simple file transfer/ping test; B from event logs).
- `f` (serial fraction) estimated in Part 1 by profiling the baseline and a `local[1]` run on the sample: driver-side collect/sort/write + job setup.

### 11.2 Targets (finalised in Part 1 from profiling and the model in `report/part1/predict.py`)
Predicted values use the 5 GHz-router scenario and the measured task slowdown (k = 1.39 at 2 threads); targets sit slightly below the predictions.
| Target | Predicted | Target |
|---|---|---|
| T1 Single node, local[4] vs local[1] | 2.38× | ≥ 2.2× |
| T2 3 nodes vs 1 node, strong scaling, full October | 2.11× | ≥ 1.9× |
| T3 Full October on 3 nodes (baseline: 526 s, 1 run) | 135.5 s | ≤ 2.5 min |
| T4 Weak-scaling efficiency at 3 nodes | 75% | ≥ 70% |
| T5 Shuffle share of total time at 3 nodes | 25% | ≤ 30% |
| T6 Salting: max/median task time ratio | — | reduced by ≥ 50% |
| T7 Failure run | — | completes automatically, output IDENTICAL |
| T8 Recovery overhead | — | ≤ 30% of failure-free runtime |

---|---|
| Single node, local[4] vs local[1] (4 physical cores) | ≥ 3.0× |
| 3 nodes vs 1 node, strong scaling | ≥ 2.2× (re-check after measuring LAN bandwidth in Part 1; a Wi-Fi hotspot may make this optimistic — prefer a router on 5 GHz or Ethernet) |
| Weak-scaling efficiency at 3 nodes | ≥ 75% |
| Shuffle share of total time | ≤ 25% |
| Salting: max/median task time ratio | reduced by ≥ 50% |
| Failure run | completes automatically, output IDENTICAL |
| Recovery overhead | ≤ 30% of failure-free runtime |

---

## 12. Cluster Setup (`cluster/SETUP.md` — expand into step-by-step)

1. Same Ubuntu, Java, Spark, Python, PySpark versions on all 3 laptops.
2. Network: private phone hotspot or router (campus Wi-Fi may block device-to-device traffic). Static/reserved IPs; add `pc1 pc2 pc3` to `/etc/hosts` on every node.
3. `SPARK_HOME` and `PATH` in `~/.bashrc`; `PYSPARK_PYTHON` = the same Python path on all nodes.
4. `conf/spark-env.sh` on PC-1: `SPARK_MASTER_HOST=pc1`.
5. Firewall (ufw) on all nodes: allow 7077 (master), 8080/8081 (UIs), 4040 (app UI), the fixed driver/blockManager ports (§6.5) — or disable ufw on the private network and state it.
6. Copy the dataset to `/data/shoppulse/` on every node (same path); verify with `sha256sum`.
7. Start: PC-1 `start-master.sh`; every node `start-worker.sh spark://pc1:7077`. Check http://pc1:8080 shows 3 workers.
8. Smoke test: `spark-submit --master spark://pc1:7077 jobs/shoppulse.py --input /data/shoppulse/sample.csv ...`.
9. Development without the cluster: 3 VMs on one PC or `local[n]` — never use VM-on-one-host numbers for final scaling results.

---

## 13. Dashboard (`dashboard/app.py`, Streamlit)

Reads CSVs from an `out/<run_id>/` directory and `results/`.

| Page | Content |
|---|---|
| Overview | Rows processed, run time, nodes, IDENTICAL badge from `compare.py` |
| Funnel | Views → carts → purchases per category / brand, conversion % |
| Trends | Revenue heatmap (day-of-week × hour), daily revenue line |
| Products | Top sellers by revenue; viewed-but-never-bought list |
| Abandonment | Abandoned-session rate; top abandoned products |
| Bots | Count of bot sessions, share of all views, top bot sessions |
| Performance | Speedup/efficiency vs cores and nodes with Amdahl/Gustafson curves; Karp–Flatt; compute vs shuffle bars; salting before/after; recovery overhead |

Live progress during the demo is shown in the Spark UI (http://pc1:4040), not the dashboard.

---

## 14. Demo Script (5–7 minutes)

1. (30 s) Problem: 5.7 GB / 42 M events, single PC takes `<MEASURE>`.
2. (60 s) Spark master UI: 3 workers alive; show hardware table.
3. (90 s) Launch the cluster run; Spark UI shows stages and tasks across 3 machines.
4. (60 s) Run `cluster/kill_worker.sh pc2` mid-stage; UI shows failed then retried tasks; job completes.
5. (30 s) `python scripts/compare.py out/baseline out/demo` → IDENTICAL.
6. (90 s) Dashboard: funnel, trends, abandonment, bots, performance page.

---

## 15. Timeline and Deliverables (dates from the brief)

| Part | Dates | Marks | Deliverable (ZIP `CCP_Part<n>_<RollNumbers>.zip`, reports PDF, Times New Roman 12 pt, title page with all members) |
|---|---|---|---|
| 1 | 30 Nov – 7 Dec 2026 | 30 (theory) | Design report ≤ 8 pages: architecture diagrams, profiling evidence, performance prediction, work plan, member roles; design review with instructor |
| 2 | 8 – 14 Dec 2026 | 30 (lab) | Source code, build/run script, README, correctness tests, raw timing CSV, progress report ≤ 4 pages |
| 3 | 15 – 21 Dec 2026 | 40 (lab) | Complete source + Git history, deployment/run scripts, raw timing data, final report ≤ 12 pages, contribution statement; live demo 5–7 min; individual viva |

### 15.1 Build order for Claude Code
1. `config.py`, `tests/data/tiny.csv`, `tests/expected/` (hand-computed), `baseline/` → `test_baseline.py` passes.
2. `jobs/common.py`, `jobs/analyses.py`, `jobs/shoppulse.py` → `test_spark.py` passes on `local[2]`.
3. `scripts/make_sample.py`, `scripts/compare.py` → `test_equivalence.py` passes on the 1% sample.
4. Profiling run on the sample (baseline + local[1]) → numbers for the Part 1 report.
5. `scripts/run_bench.py`, `scripts/metrics.py`, `scripts/plots.py`.
6. Part 2 experiments (§8.1–8.5).
7. `cluster/` scripts + `SETUP.md`; cluster smoke test.
8. `scripts/parse_eventlog.py`; strong/weak scaling; fault runs (§8.6).
9. `dashboard/app.py`.
10. README, report figures.

---

## 16. Rubric Mapping

| Part | Criterion | Marks | Covered by |
|---|---|---|---|
| 1 | Problem analysis and targets | 6 | §2, §3, §11.2, profiling (§15.1 step 4) |
| 1 | Decomposition and architecture | 12 | §4, §6.4, §8.6 |
| 1 | Alternatives and trade-offs | 6 | §4.5, §4.4 |
| 1 | Performance prediction and test plan | 6 | §11, §7.2, §10 |
| 2 | Sequential baseline and correctness | 6 | §6.3, §7 |
| 2 | Multi-threaded implementation | 12 | §6.4, §8.1 |
| 2 | Synchronisation and load balancing | 6 | §8.2, §8.3, §8.5 |
| 2 | Node-level performance analysis | 6 | §8.1, §10, §11 |
| 3 | Distributed implementation | 14 | §4.1, §12, §10.3 |
| 3 | Fault tolerance | 8 | §8.6 |
| 3 | Scalability evaluation | 10 | §10.3, §10.4, §11 |
| 3 | Report, demonstration and viva | 8 | §13, §14, §18 |

---

## 17. Team Roles

| Member | Ownership |
|---|---|
| M1 — Abdul Moaiz (233507) | Baseline, parsing/cleaning, tests, correctness, Part 2 experiments 8.3–8.4 |
| M2 — Abdullah Nadeem (233577) | Spark job, partitioning and skew experiments (8.2, 8.5), cluster setup, fault tolerance (8.6) |
| M3 — Shah Abdullah (233585) | Benchmark harness, event-log parsing, metrics and plots, dashboard, report assembly |

Every member must be able to explain the whole system. Contribution statement in Part 3 is backed by Git history.

---

## 18. Viva Preparation

| Question | Answer |
|---|---|
| What does ShopPulse do? | Analyses 5.7 GB (42 M) of online-shop events on a 3-laptop Spark cluster: funnel, trends, abandonment, top sellers, bots; survives a lost laptop; output identical to a sequential baseline. |
| Where is shared-memory parallelism? | Each executor runs several task threads in one JVM on one machine's cores; Part 2 uses `local[n]`. |
| Where is distributed parallelism? | The driver splits work into tasks per partition and the master/workers run them on 3 machines; shuffles move data between them. |
| Why partition by session? | Abandonment and bot detection need all events of a session together; hash partitioning on `user_session` guarantees that. Partitioning by time would split sessions at boundaries. |
| What is a shuffle and why is it expensive? | Redistributing rows by key across partitions/nodes: disk writes, network transfer, deserialisation. Measured via event logs. |
| How does Spark survive a dead worker? | Tasks on the lost executor are retried elsewhere; lost shuffle outputs cause fetch failures and the parent stage partitions are recomputed from lineage (the recorded chain of transformations from the input files). |
| Why is the output exact? | Integer counts and integer cents; integer addition is associative and commutative, so order and retries don't matter; time parsed by substring in UTC; sorted output. |
| Why not floats for price? | Float addition is not associative; different partition orders could change the last digits. |
| What was the driver-variable bug? | Each task gets a serialised copy of the closure; increments happen on copies, the driver never sees them. Accumulators send updates back to the driver. |
| Why are Python UDFs slow? | Every row is serialised from the JVM to a Python worker process and back; built-in functions run inside the JVM, optimised by Catalyst. |
| What is skew and how did you fix it? | A few hot keys make a few tasks much longer than others; salting splits a hot key into K sub-keys, aggregates, then combines. |
| Why did you disable AQE? | AQE re-plans partitions and splits skewed joins automatically, which would hide the effects we measure; one run with AQE on is compared. |
| Why does speedup flatten? | Serial driver work (Amdahl), shuffle cost growing with nodes, hyperthreads beyond physical cores, disk bandwidth; Karp–Flatt shows which. |
| Strong vs weak scaling? | Strong: fixed data, more nodes → faster. Weak: data grows with nodes → time ideally constant. |
| Why not MPI? | Standard MPI aborts the whole job on a process failure (stated in the brief); Spark recovers. |
| Why local copies instead of HDFS? | Simpler setup; trade-off: no data-locality scheduling and disk usage × nodes. |
| How did you choose bot thresholds? | From the distribution of views per session on the sample (Part 1 profiling); justified in the report. |

---

## 19. Known Limitations

- Driver/master is a single point of failure (outside the failure model).
- Duplicated source rows are kept (documented, rate measured).
- Bot rule is a heuristic, no labelled ground truth.
- Baseline memory use is high for session analyses; run on the 32 GB machine.
- Laptops differ in speed (heterogeneous cluster) — reported, partly absorbed by dynamic task scheduling.
- Wi-Fi/hotspot network bandwidth limits shuffle-heavy stages.

---

## 20. Acknowledgements (for the report)

- Dataset: Kaggle "eCommerce behavior data from multi category store" (mkechinov) — licence TODO(verify).
- Apache Spark / PySpark (Apache License 2.0), pandas, matplotlib, Streamlit, pytest — verify each licence for the versions used.
- AI tools: state which tools were used and for what (ideation, planning, code assistance). Every member must be able to explain all submitted code.

## 21. References

1. P. Pacheco and M. Malensek, *An Introduction to Parallel Programming*, 2nd ed., Morgan Kaufmann, 2021.
2. A. Grama, A. Gupta, G. Karypis and V. Kumar, *Introduction to Parallel Computing*, 2nd ed., Addison-Wesley, 2003.
3. M. van Steen and A. S. Tanenbaum, *Distributed Systems*, 4th ed., 2023.
4. M. Kleppmann and C. Riccomini, *Designing Data-Intensive Applications*, 2nd ed., O'Reilly, 2026.
5. Apache Spark documentation. https://spark.apache.org/docs/latest/
6. Kaggle dataset page. https://www.kaggle.com/datasets/mkechinov/ecommerce-behavior-data-from-multi-category-store

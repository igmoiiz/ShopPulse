#!/usr/bin/env bash
# Part 2 experiments on one node (CLAUDE.md §8). Every configuration: 1 warm-up + 5 timed runs,
# appended to results/timings.csv. Run from the repository root on an otherwise idle machine:
#     bash scripts/run_part2.sh
# Safe to re-run after an interruption: configurations already in timings.csv are skipped.
# Needs data/subset_10pct.csv and data/sample.csv (scripts/make_subsets.py, scripts/make_sample.py).
set -euo pipefail

if [ -x .venv/Scripts/python ]; then BIN=.venv/Scripts; else BIN=.venv/bin; fi  # Windows / Linux
PY=$BIN/python
export PYSPARK_PYTHON="$(pwd)/${PY#./}"
BENCH="$PY scripts/run_bench.py --impl spark --part 2 --skip-done"  # resumes: measured configs are skipped
SUBSET="--input data/subset_10pct.csv --dataset subset10"
SAMPLE="--input data/sample.csv --dataset sample"

echo "== 1. Thread scaling: 1, 2, 4, 8 task threads (4 physical cores, 8 logical)"
for n in 1 2 4 8; do
  $BENCH --experiment main --master "local[$n]" $SUBSET
done

echo "== 2. Partitioning strategies at local[4] (hash with 48 partitions comes from step 1)"
for s in none range; do
  $BENCH --experiment partitioning --master "local[4]" --strategy $s $SUBSET
done
for p in 4 8 24 96 200 400; do
  $BENCH --experiment partitioning --master "local[4]" --strategy hash --partitions $p $SUBSET
done

echo "== 3. Skew and salting at local[4]: K = 1, 4, 16 with AQE off, then K = 1 with AQE on"
for k in 1 4 16; do
  $BENCH --experiment skew --master "local[4]" --salt $k $SUBSET
done
$BENCH --experiment skew --master "local[4]" --salt 1 --aqe $SUBSET

echo "== 4. Python UDF vs built-in functions, 1% sample, 1/2/4/8 threads"
for n in 1 2 4 8; do
  for v in builtin udf; do
    $BENCH --experiment udf --master "local[$n]" --strategy $v $SAMPLE
  done
done

echo "== 5. Race-condition demo (correctness, not timing)"
$BIN/spark-submit --master "local[4]" jobs/experiments/race_demo.py --input data/sample.csv   2>/dev/null | tail -1 > results/part2_race_demo.json
cat results/part2_race_demo.json
echo "== done"

"""SparkSession builder, reading + cleaning (CLAUDE.md §6.2) and the CSV writer."""
import json
import urllib.request
from pathlib import Path

from pyspark.sql import SparkSession
from pyspark.sql import functions as F

import config
# One shared writer guarantees the baseline and Spark write identical bytes.
# It is plain Python and runs only on the driver, so Spark itself stays independent.
from baseline.baseline import write_sorted_csv  # noqa: F401  (re-exported)


LOG_DIR = Path(__file__).resolve().parent.parent / "logs"


def build_spark(app_name="ShopPulse", master=None, shuffle_partitions=48, aqe=False, event_log=False):
    """Create the SparkSession with the settings of §6.5.

    `master` is only set when given; under spark-submit the --master flag decides.
    event_log=True writes Spark event logs to logs/ (needs Linux, or winutils.exe on Windows).
    """
    builder = (
        SparkSession.builder.appName(app_name)
        .config("spark.sql.session.timeZone", "UTC")  # deterministic time parsing
        .config("spark.sql.adaptive.enabled", str(aqe).lower())  # off: controlled experiments
        .config("spark.sql.shuffle.partitions", str(shuffle_partitions))
    )
    if event_log:
        LOG_DIR.mkdir(exist_ok=True)
        # One plain JSON-lines file per run, named after the application id (Spark 4 otherwise
        # writes a folder of rolling, compressed files); scripts/parse_eventlog.py reads it.
        builder = (builder.config("spark.eventLog.enabled", "true")
                   .config("spark.eventLog.dir", LOG_DIR.as_uri())
                   .config("spark.eventLog.rolling.enabled", "false")
                   .config("spark.eventLog.compress", "false"))
    if master:
        builder = builder.master(master)
    return builder.getOrCreate()


def skew_of(base, stage):
    """Slowest task time / median task time in one stage. 1.0 = perfectly even; large = skew."""
    summary = _get_json(f"{base}/stages/{stage['stageId']}/{stage['attemptId']}/taskSummary?quantiles=0.5,1.0")
    median_ms, max_ms = summary["executorRunTime"]
    return round(max_ms / max(median_ms, 1), 2)


def stage_metrics(spark):
    """Sum task metrics over all completed stages, read from Spark's REST API (§10.4).

    The application UI (port 4040 by default) serves the same numbers as the event logs.
    Returns seconds for times and bytes for shuffle volume.
    """
    base = f"{spark.sparkContext.uiWebUrl}/api/v1/applications/{spark.sparkContext.applicationId}"
    stages = _get_json(f"{base}/stages?status=complete")
    total = {key: sum(stage.get(key, 0) for stage in stages) for key in (
        "executorRunTime", "shuffleFetchWaitTime", "shuffleWriteTime",
        "shuffleReadBytes", "shuffleWriteBytes")}

    # Load balance: in the stage with the most task time, how much longer is the slowest
    # task than the median task? 1.0 = perfectly even; large = skew (one task holds everyone up).
    multi = [s for s in stages if s["numTasks"] >= 2]
    heaviest = max(multi, key=lambda s: s["executorRunTime"])
    # Key skew shows up after a shuffle (all rows of one key land in one task), so also measure
    # the stage that reads the most shuffle data. The heaviest stage is often the file read,
    # whose tasks are even-sized file splits and therefore hide key skew.
    shuffled = max(multi, key=lambda s: s["shuffleReadBytes"])
    return {
        "task_skew": skew_of(base, heaviest),
        "shuffle_skew": skew_of(base, shuffled) if shuffled["shuffleReadBytes"] > 0 else "",
        "heaviest_stage_tasks": heaviest["numTasks"],
        "compute_s": round(total["executorRunTime"] / 1000, 3),          # milliseconds
        "shuffle_wait_s": round(total["shuffleFetchWaitTime"] / 1000, 3),  # milliseconds
        "shuffle_write_s": round(total["shuffleWriteTime"] / 1e9, 3),      # nanoseconds
        "shuffle_bytes": total["shuffleWriteBytes"],
        "shuffle_read_bytes": total["shuffleReadBytes"],
        "stages": len(stages),
    }


def read_events(spark, paths):
    """Read the input lines and return one row per line with a boolean `ok` column.

    Rows with ok = true are clean, ok = false are malformed. Lines are split on ','
    exactly like the baseline (no CSV quote handling), so both count the same rows.
    """
    lines = spark.read.text(paths).where(F.col("value") != config.HEADER)
    f = F.split("value", ",", -1)

    def field(i):
        # F.get returns null instead of failing when the line has too few fields.
        return F.get(f, i)

    event_time, price = field(0), field(6)
    product_id, user_id = field(2), field(7)
    # try_to_timestamp gives null for impossible dates such as month 13.
    timestamp = F.try_to_timestamp(F.substring(event_time, 1, 19), F.lit("yyyy-MM-dd HH:mm:ss"))

    ok = (
        (F.size(f) == config.NUM_FIELDS)
        & price.rlike(config.PRICE_RE)
        & product_id.rlike(config.ID_RE)
        & user_id.rlike(config.ID_RE)
        & event_time.rlike(config.TIME_RE)
        & timestamp.isNotNull()
    )
    # rlike on a null field gives null, so turn "unknown" into false.
    ok = F.coalesce(ok, F.lit(False))

    def or_unknown(column):
        return F.when(column == "", F.lit(config.UNKNOWN)).otherwise(column)

    # try_cast: malformed rows give null instead of an error; they are filtered out anyway.
    return lines.select(
        ok.alias("ok"),
        F.substring(event_time, 1, 10).alias("date"),
        F.substring(event_time, 12, 2).alias("hour"),
        F.unix_seconds(timestamp).alias("ts"),
        field(1).alias("event_type"),
        product_id.try_cast("long").alias("product_id"),
        or_unknown(field(4)).alias("category_code"),
        or_unknown(field(5)).alias("brand"),
        # Decimal, never float, so cents are exact.
        (price.try_cast("decimal(12,2)") * 100).cast("long").alias("price_cents"),
        user_id.try_cast("long").alias("user_id"),
        field(8).alias("user_session"),
    )


def _get_json(url):
    with urllib.request.urlopen(url) as response:
        return json.load(response)


def collect_rows(df):
    """Collect a small result DataFrame to the driver as a list of plain tuples."""
    return [tuple(row) for row in df.collect()]

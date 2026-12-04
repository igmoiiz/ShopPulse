"""One function per analysis of CLAUDE.md §5, DataFrame API only (no Python UDFs).

Each function returns a small DataFrame whose columns match the output CSV.
"""
from pyspark.sql import functions as F


def _count_if(condition):
    """Number of rows where condition is true (sum of 1/0)."""
    return F.sum(F.when(condition, 1).otherwise(0))


def _revenue():
    """Sum of price_cents over purchase events only."""
    return F.sum(F.when(F.col("event_type") == "purchase", F.col("price_cents")).otherwise(0))


def _type_counts():
    """views, carts, purchases, revenue_cents: shared by trends and products."""
    event_type = F.col("event_type")
    return [
        _count_if(event_type == "view").alias("views"),
        _count_if(event_type == "cart").alias("carts"),
        _count_if(event_type == "purchase").alias("purchases"),
        _revenue().alias("revenue_cents"),
    ]


def funnel(clean, key):
    """§5.1 / §5.2: events and revenue per (key, event_type); key is category_code or brand."""
    return clean.groupBy(key, "event_type").agg(
        F.count("*").alias("events"), _revenue().alias("revenue_cents"))


def trends(clean):
    """§5.3: counts and revenue per (date, hour)."""
    return clean.groupBy("date", "hour").agg(*_type_counts())


def products(clean):
    """§5.4: counts and revenue per product."""
    return clean.groupBy("product_id").agg(*_type_counts())


def sessions(session_events):
    """Per-session totals used by §5.5 and §5.6 (input: rows with a session only)."""
    event_type = F.col("event_type")
    return session_events.groupBy("user_session").agg(
        F.max(event_type == "cart").alias("has_cart"),
        F.max(event_type == "purchase").alias("has_purchase"),
        F.count("*").alias("events"),
        _count_if(event_type == "view").alias("views"),
        (F.max("ts") - F.min("ts")).alias("duration_s"),
        F.min("user_id").alias("user_id"),
    )


def abandonment(session_events, session_totals):
    """§5.5: number of distinct abandoned sessions in which each product was carted."""
    abandoned = session_totals.where(F.col("has_cart") & ~F.col("has_purchase")).select("user_session")
    carted = session_events.where(F.col("event_type") == "cart").select("user_session", "product_id").distinct()
    return (carted.join(abandoned, "user_session")
            .groupBy("product_id").agg(F.count("*").alias("abandoned_sessions")))


def abandonment_summary(session_totals):
    """§5.5: one row with sessions, cart_sessions, abandoned_sessions."""
    has_cart, has_purchase = F.col("has_cart"), F.col("has_purchase")
    return session_totals.agg(
        F.count("*").alias("sessions"),
        F.coalesce(_count_if(has_cart), F.lit(0)).alias("cart_sessions"),
        F.coalesce(_count_if(has_cart & ~has_purchase), F.lit(0)).alias("abandoned_sessions"),
    )


def bots(session_totals, min_views, views_per_min):
    """§5.6: views >= min_views and views * 60 >= views_per_min * max(60, duration_s).

    Written without division: in Spark '/' returns a double.
    """
    views, duration = F.col("views"), F.col("duration_s")
    is_bot = (views >= min_views) & (views * 60 >= views_per_min * F.greatest(F.lit(60), duration))
    return session_totals.where(is_bot).select("user_session", "user_id", "events", "views", "duration_s")


def summary(events):
    """§5.7: row counts. Input: every line with its `ok` flag (from common.read_events)."""
    ok = F.col("ok")
    return events.agg(
        F.count("*").alias("rows_read"),
        F.coalesce(_count_if(~ok), F.lit(0)).alias("rows_malformed"),
        F.coalesce(_count_if(ok), F.lit(0)).alias("rows_clean"),
        F.coalesce(_count_if(ok & (F.col("user_session") == "")), F.lit(0)).alias("rows_no_session"),
    )

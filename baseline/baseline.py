"""Sequential baseline: computes every analysis of CLAUDE.md §5 in one pass.

Standard library only (no Spark), so it is an independent correctness reference.

Usage:
    python -m baseline.baseline --input data/2019-Oct.csv --out out/baseline
"""
import argparse
import json
import time
from collections import defaultdict
from pathlib import Path

import config
from baseline.memory import peak_memory_mb
from baseline.parse import parse_line

# Positions in the per-session list (a list uses far less memory than a dict per session).
HAS_CART, HAS_PURCHASE, EVENTS, VIEWS, FIRST_TS, LAST_TS, MIN_USER_ID = range(7)


def new_state():
    """All running totals, filled in while reading the file."""
    return {
        "rows_read": 0,
        "rows_malformed": 0,
        "rows_clean": 0,
        "rows_no_session": 0,
        # (category_code, event_type) -> [events, revenue_cents]
        "funnel": defaultdict(lambda: [0, 0]),
        # (brand, event_type) -> [events, revenue_cents]
        "brand_funnel": defaultdict(lambda: [0, 0]),
        # (date, hour) -> [views, carts, purchases, revenue_cents]
        "trends": defaultdict(lambda: [0, 0, 0, 0]),
        # product_id -> [views, carts, purchases, revenue_cents]
        "products": defaultdict(lambda: [0, 0, 0, 0]),
        # user_session -> [has_cart, has_purchase, events, views, first_ts, last_ts, min_user_id]
        "sessions": {},
        # user_session -> set of carted product_ids (only sessions that have a cart event)
        "carted": defaultdict(set),
    }


def add_event(state, e):
    """Update every analysis with one clean event."""
    is_view = e.event_type == "view"
    is_cart = e.event_type == "cart"
    is_purchase = e.event_type == "purchase"
    revenue = e.price_cents if is_purchase else 0

    for table, key in (("funnel", (e.category_code, e.event_type)),
                       ("brand_funnel", (e.brand, e.event_type))):
        totals = state[table][key]
        totals[0] += 1
        totals[1] += revenue

    for table, key in (("trends", (e.date, e.hour)), ("products", e.product_id)):
        totals = state[table][key]
        totals[0] += is_view  # True counts as 1
        totals[1] += is_cart
        totals[2] += is_purchase
        totals[3] += revenue

    if e.user_session == "":
        state["rows_no_session"] += 1
        return

    s = state["sessions"].get(e.user_session)
    if s is None:
        s = [False, False, 0, 0, e.ts, e.ts, e.user_id]
        state["sessions"][e.user_session] = s
    s[HAS_CART] = s[HAS_CART] or is_cart
    s[HAS_PURCHASE] = s[HAS_PURCHASE] or is_purchase
    s[EVENTS] += 1
    s[VIEWS] += is_view
    s[FIRST_TS] = min(s[FIRST_TS], e.ts)
    s[LAST_TS] = max(s[LAST_TS], e.ts)
    s[MIN_USER_ID] = min(s[MIN_USER_ID], e.user_id)
    if is_cart:
        state["carted"][e.user_session].add(e.product_id)


def read_files(state, input_paths, parse_only=False):
    """Read every input line, parse it and (unless parse_only) aggregate it."""
    for path in input_paths:
        with open(path, encoding="utf-8") as f:
            for line in f:
                line = line.rstrip("\n")
                if line == config.HEADER:
                    continue
                state["rows_read"] += 1
                event = parse_line(line)
                if event is None:
                    state["rows_malformed"] += 1
                    continue
                state["rows_clean"] += 1
                if not parse_only:
                    add_event(state, event)


def is_bot(views, duration_s, min_views, views_per_min):
    """Bot rule of §5.6, written without division so it is exact in Spark too."""
    return views >= min_views and views * 60 >= views_per_min * max(60, duration_s)


def write_sorted_csv(rows, header, path):
    """Write rows sorted by their key columns (which come first) as a plain CSV.

    No quoting is needed: string fields came from splitting on ',' so they hold no commas.
    newline="" keeps '\\n' line endings on Windows too, so files compare byte for byte.
    """
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(",".join(header) + "\n")
        for row in sorted(rows):
            f.write(",".join(str(value) for value in row) + "\n")


def write_outputs(state, out_dir, bot_min_views, bot_views_per_min):
    """Turn the running totals into the result CSVs of §5."""
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)

    write_sorted_csv(
        [(cat, et, n, rev) for (cat, et), (n, rev) in state["funnel"].items()],
        ["category_code", "event_type", "events", "revenue_cents"], out / "funnel.csv")
    write_sorted_csv(
        [(brand, et, n, rev) for (brand, et), (n, rev) in state["brand_funnel"].items()],
        ["brand", "event_type", "events", "revenue_cents"], out / "brand_funnel.csv")
    write_sorted_csv(
        [(date, hour, *totals) for (date, hour), totals in state["trends"].items()],
        ["date", "hour", "views", "carts", "purchases", "revenue_cents"], out / "trends.csv")
    write_sorted_csv(
        [(pid, *totals) for pid, totals in state["products"].items()],
        ["product_id", "views", "carts", "purchases", "revenue_cents"], out / "products.csv")

    # Cart abandonment (§5.5): sessions with a cart event but no purchase.
    sessions = state["sessions"]
    abandoned_per_product = defaultdict(int)
    abandoned_sessions = 0
    for session_id, products in state["carted"].items():
        if not sessions[session_id][HAS_PURCHASE]:
            abandoned_sessions += 1
            for pid in products:
                abandoned_per_product[pid] += 1
    write_sorted_csv(list(abandoned_per_product.items()),
                     ["product_id", "abandoned_sessions"], out / "abandonment.csv")
    write_sorted_csv([(len(sessions), len(state["carted"]), abandoned_sessions)],
                     ["sessions", "cart_sessions", "abandoned_sessions"],
                     out / "abandonment_summary.csv")

    # Bot sessions (§5.6).
    bots = []
    for session_id, s in sessions.items():
        duration_s = s[LAST_TS] - s[FIRST_TS]
        if is_bot(s[VIEWS], duration_s, bot_min_views, bot_views_per_min):
            bots.append((session_id, s[MIN_USER_ID], s[EVENTS], s[VIEWS], duration_s))
    write_sorted_csv(bots, ["user_session", "user_id", "events", "views", "duration_s"],
                     out / "bots.csv")

    write_sorted_csv(
        [(state["rows_read"], state["rows_malformed"], state["rows_clean"], state["rows_no_session"])],
        ["rows_read", "rows_malformed", "rows_clean", "rows_no_session"], out / "summary.csv")


def run(input_paths, out_dir, bot_min_views=config.BOT_MIN_VIEWS,
        bot_views_per_min=config.BOT_VIEWS_PER_MIN, parse_only=False):
    """Run the whole baseline and return a dict of timings and row counts."""
    start = time.perf_counter()
    state = new_state()
    read_files(state, input_paths, parse_only)
    after_read = time.perf_counter()
    if not parse_only:
        write_outputs(state, out_dir, bot_min_views, bot_views_per_min)
    end = time.perf_counter()

    # Names follow results/timings.csv (§10.5). The baseline reads, parses and aggregates in
    # one pass, so that pass is reported as analyses_s; a --parse-only run reports it as
    # read_clean_s. Aggregation time ≈ analyses_s (full run) − read_clean_s (parse-only run).
    pass_key = "read_clean_s" if parse_only else "analyses_s"
    return {
        "impl": "baseline-parse" if parse_only else "baseline",
        "rows_read": state["rows_read"],
        pass_key: round(after_read - start, 3),
        "write_s": round(end - after_read, 3),
        "total_s": round(end - start, 3),
        "peak_mem_mb": peak_memory_mb(),
    }


def main():
    parser = argparse.ArgumentParser(description="ShopPulse sequential baseline")
    parser.add_argument("--input", nargs="+", required=True, help="one or more event CSV files")
    parser.add_argument("--out", required=True, help="output directory for result CSVs")
    parser.add_argument("--bot-min-views", type=int, default=config.BOT_MIN_VIEWS)
    parser.add_argument("--bot-views-per-min", type=int, default=config.BOT_VIEWS_PER_MIN)
    parser.add_argument("--parse-only", action="store_true",
                        help="only read and parse (profiling: aggregation time = full run - this)")
    args = parser.parse_args()

    timings = run(args.input, args.out, args.bot_min_views, args.bot_views_per_min, args.parse_only)
    print(json.dumps(timings))  # one JSON line, read later by scripts/run_bench.py


if __name__ == "__main__":
    main()

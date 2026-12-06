"""ShopPulse dashboard (CLAUDE.md §13): business answers and performance results in one page.

Reads the result CSVs of one run (out/<run>/) and the measurement files in results/.
Rates and percentages are computed here only; the compared CSVs hold integers (CLAUDE.md §0 rule 5).

Usage:
    streamlit run dashboard/app.py
"""
import os
import sys
from pathlib import Path

import pandas as pd
import streamlit as st

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import config  # noqa: E402
from scripts.compare import compare_dirs  # noqa: E402
from scripts.metrics import amdahl, karp_flatt  # noqa: E402

OUT = ROOT / "out"
# SHOPPULSE_RESULTS lets the tests point the dashboard at a folder of made-up measurements.
RESULTS = Path(os.environ.get("SHOPPULSE_RESULTS", ROOT / "results"))
DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


@st.cache_data
def load(run_dir, name):
    """One result table of a run; ids stay text so they are shown exactly as in the CSV."""
    return pd.read_csv(Path(run_dir) / f"{name}.csv", dtype={"product_id": str, "user_id": str, "hour": str})


@st.cache_data
def load_timings():
    path = RESULTS / "timings.csv"
    return pd.read_csv(path) if path.exists() else pd.DataFrame()


def money(cents):
    """Integer cents -> dollars, for display only."""
    return cents / 100


def short_name(path):
    """A result folder as shown in the sidebar: its path below out/."""
    return "—" if path is None else Path(path).relative_to(OUT).as_posix()


def run_dirs():
    """Every folder under out/ that holds a complete set of result CSVs."""
    return sorted(str(p.parent) for p in OUT.glob("**/summary.csv") if (p.parent / "funnel.csv").exists())


# ---------------------------------------------------------------------------------- pages
def overview(run, reference):
    summary = load(run, "summary").iloc[0]
    trends = load(run, "trends")
    c1, c2, c3, c4 = st.columns(4)
    c1.metric("Rows read", f"{summary.rows_read:,}")
    c2.metric("Malformed rows", f"{summary.rows_malformed:,}")
    c3.metric("Purchases", f"{trends.purchases.sum():,}")
    c4.metric("Revenue", f"${money(trends.revenue_cents.sum()):,.2f}")

    if reference and reference != run:
        problems = compare_dirs(reference, run)
        if problems:
            st.error(f"DIFFERENT from out/{short_name(reference)}")
            st.code("\n".join(problems))
        else:
            st.success(f"IDENTICAL to out/{short_name(reference)} (byte-for-byte, every CSV)")

    timings = load_timings()
    if not timings.empty:
        st.subheader("Recorded runs (median of the timed repeats)")
        table = (timings.groupby(["part", "experiment", "impl", "master", "nodes", "dataset"], dropna=False)
                 .total_s.agg(["median", "count"]).reset_index()
                 .rename(columns={"median": "median_s", "count": "runs"}))
        st.dataframe(table, hide_index=True)


def funnel_page(run):
    by = st.radio("Group by", ["category", "brand"], horizontal=True)
    table = load(run, "funnel" if by == "category" else "brand_funnel")
    key = table.columns[0]
    wide = table.pivot_table(index=key, columns="event_type", values="events", aggfunc="sum", fill_value=0)
    for kind in ("view", "cart", "purchase"):
        if kind not in wide:
            wide[kind] = 0
    wide["revenue $"] = money(table.groupby(key).revenue_cents.sum())
    # Columns are read with ["..."]: wide.view would be pandas' own .view() method, not the column.
    views = wide["view"].where(wide["view"] > 0)  # no division by zero
    wide["cart % of views"] = (100 * wide["cart"] / views).round(2)
    wide["purchase % of views"] = (100 * wide["purchase"] / views).round(2)
    wide = wide.sort_values("view", ascending=False)

    total = wide[["view", "cart", "purchase"]].sum()
    st.bar_chart(total.rename("events"))
    st.caption(f"Overall: {100 * total['cart'] / total['view']:.2f}% of views lead to a cart event, "
               f"{100 * total['purchase'] / total['view']:.2f}% to a purchase.")
    top = st.slider("Show top", 5, 100, 20)
    st.dataframe(wide.head(top)[["view", "cart", "purchase", "cart % of views", "purchase % of views", "revenue $"]])


def trends_page(run):
    trends = load(run, "trends")
    trends["day"] = pd.to_datetime(trends.date).dt.day_of_week.map(dict(enumerate(DAYS)))
    trends["revenue $"] = money(trends.revenue_cents)

    st.subheader("Daily revenue")
    st.line_chart(trends.groupby("date")["revenue $"].sum())

    st.subheader("Revenue by day of week and hour (UTC)")
    heat = trends.pivot_table(index="day", columns="hour", values="revenue $", aggfunc="sum", fill_value=0)
    heat = heat.reindex([d for d in DAYS if d in heat.index])
    st.dataframe(heat.style.background_gradient(cmap="Blues", axis=None).format("{:,.0f}"))


def products_page(run):
    products = load(run, "products")
    products["revenue $"] = money(products.revenue_cents)
    n = st.slider("Show top", 5, 100, 20)

    st.subheader("Top sellers by revenue")
    st.dataframe(products.nlargest(n, "revenue_cents")[["product_id", "views", "carts", "purchases", "revenue $"]],
                 hide_index=True)

    limit = config.VIEWED_NOT_BOUGHT_MIN_VIEWS
    st.subheader(f"Viewed but never bought (≥ {limit:,} views, 0 purchases)")
    never = products[(products.views >= limit) & (products.purchases == 0)]
    st.caption(f"{len(never):,} products")
    st.dataframe(never.nlargest(n, "views")[["product_id", "views", "carts"]], hide_index=True)


def abandonment_page(run):
    s = load(run, "abandonment_summary").iloc[0]
    c1, c2, c3 = st.columns(3)
    c1.metric("Sessions", f"{s.sessions:,}")
    c2.metric("Sessions with a cart", f"{s.cart_sessions:,}")
    c3.metric("Abandoned (cart, no purchase)",
              f"{100 * s.abandoned_sessions / s.cart_sessions:.1f}%" if s.cart_sessions else "—")

    st.subheader("Most abandoned products")
    abandoned = load(run, "abandonment").merge(load(run, "products"), on="product_id", how="left")
    n = st.slider("Show top", 5, 100, 20)
    st.dataframe(abandoned.nlargest(n, "abandoned_sessions")[["product_id", "abandoned_sessions", "carts", "purchases"]],
                 hide_index=True)


def bots_page(run):
    bots = load(run, "bots")
    all_views = load(run, "trends").views.sum()
    st.caption(f"Rule: at least {config.BOT_MIN_VIEWS} views and at least {config.BOT_VIEWS_PER_MIN} "
               "views per minute (sessions shorter than a minute count as one minute).")
    c1, c2 = st.columns(2)
    c1.metric("Bot sessions", f"{len(bots):,}")
    c2.metric("Share of all views", f"{100 * bots.views.sum() / all_views:.2f}%" if all_views else "—")
    if bots.empty:
        st.info("No bot sessions in this run (the 1% sample thins sessions, so it never has any).")
    else:
        st.dataframe(bots.nlargest(20, "views"), hide_index=True)


def performance_page():
    timings = load_timings()
    if timings.empty:
        return st.info("No results/timings.csv yet.")

    st.subheader("Single node: thread scaling (Part 2)")
    threads = RESULTS / "part2_threads.csv"
    if threads.exists():
        st.dataframe(pd.read_csv(threads), hide_index=True)
    for name, caption in [("fig_threads.png", "Speedup and efficiency vs threads"),
                          ("fig_partitioning.png", "Session partitioning and partition count"),
                          ("fig_skew.png", "Skew before/after salting"), ("fig_udf.png", "Python UDF vs built-in")]:
        if (RESULTS / "plots" / name).exists():
            st.image(str(RESULTS / "plots" / name), caption=caption)

    st.subheader("Cluster: scaling and fault tolerance (Part 3)")
    cluster = timings[(timings.part == 3) & timings.master.astype(str).str.startswith("spark://")]
    if cluster.empty:
        return st.info("No cluster runs yet: bash scripts/run_part3.sh on PC-1.")

    medians = (cluster.groupby(["dataset", "nodes", "failure"])
               [["total_s", "compute_s", "shuffle_wait_s", "shuffle_write_s"]].median().reset_index())
    strong = medians[(medians.dataset == "oct") & (medians.failure == 0)].set_index("nodes")
    if 1 in strong.index:
        t1 = strong.loc[1, "total_s"]
        strong["speedup"] = (t1 / strong.total_s).round(2)
        strong["efficiency"] = (strong.speedup / strong.index).round(2)
        strong["karp_flatt"] = [round(karp_flatt(s, p), 3) if p > 1 else None
                                for p, s in zip(strong.index, strong.speedup)]
        f = st.number_input("Serial fraction f for the Amdahl curve", 0.0, 1.0, 0.11, 0.01)
        strong["amdahl"] = [round(amdahl(f, p), 2) for p in strong.index]
        st.markdown("**Strong scaling** (full October file)")
        st.dataframe(strong[["total_s", "speedup", "efficiency", "karp_flatt", "amdahl"]])
        st.line_chart(strong[["speedup", "amdahl"]])

    weak = medians[medians.dataset.str.endswith("of3") & (medians.failure == 0)].set_index("nodes")
    if 1 in weak.index:
        weak["weak efficiency"] = (weak.loc[1, "total_s"] / weak.total_s).round(2)
        st.markdown("**Weak scaling** (n/3 of the file on n nodes; ideal efficiency 1.0)")
        st.dataframe(weak[["dataset", "total_s", "weak efficiency"]])

    st.markdown("**Compute vs shuffle** (summed over all tasks)")
    st.bar_chart(strong[["compute_s", "shuffle_wait_s", "shuffle_write_s"]] if not strong.empty else medians)

    failed = medians[(medians.dataset == "oct") & (medians.failure == 1) & (medians.nodes == 3)]
    if not failed.empty and 3 in strong.index:
        t_ok, t_fail = strong.loc[3, "total_s"], failed.total_s.iloc[0]
        ok_runs = cluster[(cluster.failure == 1)].compare_ok
        c1, c2, c3 = st.columns(3)
        c1.metric("3 nodes, no failure", f"{t_ok:.1f} s")
        c2.metric("3 nodes, PC-2 killed", f"{t_fail:.1f} s", f"+{t_fail - t_ok:.1f} s", delta_color="inverse")
        c3.metric("Recovery overhead", f"{100 * (t_fail - t_ok) / t_ok:.1f}%")
        st.caption(f"Failure runs with output IDENTICAL to the baseline: {int(ok_runs.sum())} of {len(ok_runs)}")


# ---------------------------------------------------------------------------------- layout
st.set_page_config(page_title="ShopPulse", layout="wide")
st.title("ShopPulse")
runs = run_dirs()
page = st.sidebar.radio("Page", ["Overview", "Funnel", "Trends", "Products", "Abandonment", "Bots", "Performance"])

if page == "Performance":
    performance_page()
elif not runs:
    st.warning("No result folders under out/ yet: run the baseline or the Spark job first (README).")
else:
    run = st.sidebar.selectbox("Result folder (out/)", runs, index=len(runs) - 1, format_func=short_name)
    baselines = [r for r in runs if "baseline" in Path(r).name]
    reference = st.sidebar.selectbox("Compare with", [None] + baselines, index=1 if baselines else 0,
                                     format_func=short_name)
    {"Overview": lambda: overview(run, reference), "Funnel": lambda: funnel_page(run),
     "Trends": lambda: trends_page(run), "Products": lambda: products_page(run),
     "Abandonment": lambda: abandonment_page(run), "Bots": lambda: bots_page(run)}[page]()

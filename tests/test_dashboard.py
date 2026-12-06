"""dashboard/app.py: every page renders without an exception (Streamlit's headless AppTest).

Uses whatever result folders exist under out/; skipped when there are none (fresh clone).
"""
from pathlib import Path

import pytest

pytest.importorskip("streamlit")
import streamlit as st  # noqa: E402
from streamlit.testing.v1 import AppTest  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
APP = str(ROOT / "dashboard" / "app.py")
PAGES = ["Overview", "Funnel", "Trends", "Products", "Abandonment", "Bots", "Performance"]
HAS_RUNS = any((ROOT / "out").glob("**/summary.csv"))


@pytest.mark.parametrize("page", PAGES)
def test_page_renders(page):
    if page != "Performance" and not HAS_RUNS:
        pytest.skip("no result folders under out/")
    app = AppTest.from_file(APP, default_timeout=60).run()
    app.sidebar.radio[0].set_value(page).run()
    assert not app.exception, app.exception


def test_cluster_section_with_made_up_runs(tmp_path, monkeypatch):
    """Part 3 numbers do not exist yet, so feed the Performance page invented runs (test data only)."""
    header = "part,experiment,impl,master,nodes,dataset,failure,compare_ok,total_s,compute_s,shuffle_wait_s,shuffle_write_s"
    rows = [header]
    for nodes, seconds in ((1, 300), (2, 170), (3, 130)):
        rows += [f"3,main,spark,spark://pc1:7077,{nodes},oct,0,1,{seconds},{seconds * 3},5,4"] * 5
        rows += [f"3,main,spark,spark://pc1:7077,{nodes},oct_{nodes}of3,0,,100,280,5,4"] * 5
    rows += ["3,main,spark,spark://pc1:7077,3,oct,1,1,160,400,9,6"] * 5
    (tmp_path / "timings.csv").write_text("\n".join(rows) + "\n")
    monkeypatch.setenv("SHOPPULSE_RESULTS", str(tmp_path))
    st.cache_data.clear()  # the cache would otherwise return the real timings from earlier tests

    app = AppTest.from_file(APP, default_timeout=60).run()
    app.sidebar.radio[0].set_value("Performance").run()
    assert not app.exception, app.exception
    shown = " ".join(m.label + " " + m.value for m in app.metric)
    assert "Recovery overhead" in shown and "23.1%" in shown  # (160 - 130) / 130

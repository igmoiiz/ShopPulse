"""scripts/parse_eventlog.py on a hand-written event log with known totals (tests/data/eventlog_tiny.json).

The log has 3 tasks: one on pc1 (2 s, writes 5000 shuffle bytes in 0.1 s), one lost on pc2 with no
metrics (its executor was removed), one on pc3 (1 s, waits 0.4 s for 3000 remote bytes), and one
re-attempted stage.
"""
from pathlib import Path

from scripts.parse_eventlog import parse

LOG = Path(__file__).parent / "data" / "eventlog_tiny.json"


def test_totals():
    r = parse(LOG)
    assert r["app_s"] == 4.0                              # 5000 ms - 1000 ms
    assert (r["tasks"], r["failed_tasks"]) == (3, 1)
    assert r["compute_s"] == 3.0                          # 2000 + 1000 ms; the lost task has no metrics
    assert (r["shuffle_wait_s"], r["shuffle_write_s"]) == (0.4, 0.1)
    assert r["shuffle_share"] == round(0.5 / 3.0, 4)
    assert (r["shuffle_bytes"], r["remote_bytes"]) == (5000, 3000)
    assert (r["executors_removed"], r["stage_retries"]) == (1, 1)
    assert r["task_s_per_host"] == "pc1=2.0 pc2=0.0 pc3=1.0"

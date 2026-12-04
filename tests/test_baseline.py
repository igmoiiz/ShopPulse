"""Baseline output on tests/data/tiny.csv must equal the hand-computed tests/expected/ files."""
from pathlib import Path

import pytest

from baseline.baseline import is_bot, run
from baseline.parse import parse_line

TESTS = Path(__file__).parent
TINY = TESTS / "data" / "tiny.csv"
EXPECTED = TESTS / "expected"
EXPECTED_FILES = sorted(p.name for p in EXPECTED.glob("*.csv"))


@pytest.fixture(scope="module")
def out_dir(tmp_path_factory):
    out = tmp_path_factory.mktemp("baseline")
    # Small bot thresholds so the 6-view session in tiny.csv is a bot.
    run([TINY], out, bot_min_views=5, bot_views_per_min=3)
    return out


def test_writes_exactly_the_expected_files(out_dir):
    assert sorted(p.name for p in out_dir.glob("*.csv")) == EXPECTED_FILES


@pytest.mark.parametrize("name", EXPECTED_FILES)
def test_output_matches_expected_byte_for_byte(out_dir, name):
    assert (out_dir / name).read_bytes() == (EXPECTED / name).read_bytes()


def test_bot_rule_boundaries():
    assert is_bot(views=5, duration_s=100, min_views=5, views_per_min=3)      # 300 >= 300
    assert not is_bot(views=5, duration_s=101, min_views=5, views_per_min=3)  # 300 < 303
    assert not is_bot(views=4, duration_s=0, min_views=5, views_per_min=3)    # too few views
    assert is_bot(views=5, duration_s=0, min_views=5, views_per_min=3)        # short counts as 60 s


@pytest.mark.parametrize("line", [
    "",                                                                   # blank line
    "2019-10-01 10:00:00 UTC,view,1,1,c,b,1.00,1",                         # 8 fields
    "2019-10-01 10:00:00 UTC,view,1,1,c,b,-1.00,1,s",                      # negative price
    "2019-10-01 10:00:00 UTC,view,1,1,c,b,1.,1,s",                         # dot without cents
    "2019-02-30 10:00:00 UTC,view,1,1,c,b,1.00,1,s",                       # impossible date
    "2019-10-01 24:00:00 UTC,view,1,1,c,b,1.00,1,s",                       # hour 24
    "2019-10-01 10:00:00 UTC,view,1234567890123456789,1,c,b,1.00,1,s",     # id over 18 digits
])
def test_malformed_lines_are_rejected(line):
    assert parse_line(line) is None


def test_clean_line_is_parsed():
    e = parse_line("2019-10-01 00:00:01 UTC,purchase,007,1,,,0.1,42,s")
    assert e.ts == 1569888001  # 2019-10-01 00:00:01 UTC
    assert (e.date, e.hour) == ("2019-10-01", "00")
    assert e.product_id == 7
    assert (e.category_code, e.brand) == ("unknown", "unknown")
    assert e.price_cents == 10

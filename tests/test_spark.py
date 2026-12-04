"""Spark output (local[2]) on tests/data/tiny.csv must equal the hand-computed tests/expected/ files."""
from pathlib import Path

import pytest

pytest.importorskip("pyspark")  # these tests need PySpark + Java; skipped otherwise

from jobs.common import build_spark  # noqa: E402
from jobs.shoppulse import run  # noqa: E402

TESTS = Path(__file__).parent
TINY = TESTS / "data" / "tiny.csv"
EXPECTED = TESTS / "expected"
EXPECTED_FILES = sorted(p.name for p in EXPECTED.glob("*.csv"))


@pytest.fixture(scope="module")
def spark():
    session = build_spark("ShopPulse-test", master="local[2]", shuffle_partitions=4)
    yield session
    session.stop()


# Every session-partitioning strategy must give exactly the same answer.
@pytest.fixture(scope="module", params=["hash", "none", "range"])
def out_dir(request, spark, tmp_path_factory):
    out = tmp_path_factory.mktemp(f"spark_{request.param}")
    run(spark, [TINY], out, partitions=4, strategy=request.param,
        bot_min_views=5, bot_views_per_min=3)
    return out


def test_writes_exactly_the_expected_files(out_dir):
    assert sorted(p.name for p in out_dir.glob("*.csv")) == EXPECTED_FILES


@pytest.mark.parametrize("name", EXPECTED_FILES)
def test_output_matches_expected_byte_for_byte(out_dir, name):
    assert (out_dir / name).read_bytes() == (EXPECTED / name).read_bytes()

"""Small checks for the helper scripts."""
from scripts.duplicate_rate import count_duplicates
from scripts.make_sample import write_every_nth


def test_every_nth_keeps_header_and_every_third_row(tmp_path):
    src, dst = tmp_path / "in.csv", tmp_path / "out.csv"
    src.write_bytes(b"h\n0\n1\n2\n3\n4\n5\n6\n")

    assert write_every_nth(src, dst, every=3) == (3, 7)
    assert dst.read_bytes() == b"h\n0\n3\n6\n"


def test_duplicates_counted_only_after_first_occurrence(tmp_path):
    src = tmp_path / "in.csv"
    src.write_bytes(b"h\na\na\nb\na\nc\n")

    assert count_duplicates(src, rows=4) == (4, 2)  # a, a, b, a -> two repeats of a

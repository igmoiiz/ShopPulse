"""Measure the share of fully duplicated rows in the first N data rows of a file (§2.4).

A contiguous block is used (not the every-100th sample) because duplicated rows are
typically next to each other, and thinning the file would hide them.

Usage:
    python scripts/duplicate_rate.py --input data/2019-Oct.csv --rows 424488
"""
import argparse
from itertools import islice


def count_duplicates(path, rows):
    """Return (rows_checked, duplicate_rows): rows identical to an earlier row in the block."""
    seen = set()
    checked = duplicates = 0
    with open(path, "rb") as f:
        f.readline()  # header
        for line in islice(f, rows):
            checked += 1
            if line in seen:
                duplicates += 1
            else:
                seen.add(line)
    return checked, duplicates


def main():
    parser = argparse.ArgumentParser(description="Duplicate-row rate in the first N rows")
    parser.add_argument("--input", required=True)
    parser.add_argument("--rows", type=int, default=424488)
    args = parser.parse_args()

    checked, duplicates = count_duplicates(args.input, args.rows)
    print(f"{args.input}: {duplicates} duplicate rows in the first {checked} "
          f"({duplicates / checked:.3%})")


if __name__ == "__main__":
    main()

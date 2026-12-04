"""Write the header plus the first FRACTION of data rows of a CSV file (CLAUDE.md §10.3).

Prefix subsets keep whole sessions together (rows are in time order), unlike the
every-N-th sample. Used for weak scaling (first 1/3, 2/3, 3/3) and for profiling.

Usage:
    python scripts/make_subsets.py --input data/2019-Oct.csv --fraction 0.1 --out data/subset_10pct.csv
"""
import argparse
from itertools import islice


def write_prefix(src_path, dst_path, fraction):
    """Copy the header and the first `fraction` of data rows; return (kept, total)."""
    with open(src_path, "rb") as f:
        total = sum(1 for _ in f) - 1  # first pass: count data rows
    kept = int(total * fraction)
    with open(src_path, "rb") as src, open(dst_path, "wb") as dst:
        dst.write(src.readline())  # header
        dst.writelines(islice(src, kept))
    return kept, total


def main():
    parser = argparse.ArgumentParser(description="Make a row-prefix subset of an event CSV")
    parser.add_argument("--input", required=True)
    parser.add_argument("--fraction", type=float, required=True, help="e.g. 0.1, 0.3333")
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    kept, total = write_prefix(args.input, args.out, args.fraction)
    print(f"{args.out}: first {kept} of {total} data rows ({args.fraction:.2%})")


if __name__ == "__main__":
    main()

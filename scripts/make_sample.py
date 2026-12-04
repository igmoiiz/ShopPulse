"""Write the header plus every N-th data row of a CSV file (CLAUDE.md §2.2).

Taking every 100th row (1%) spreads the sample over the whole month, so hourly and
daily patterns are represented. (A first-1% prefix covers only ~10 hours of 1 October.)
Lines are copied as raw bytes, unchanged.

Usage:
    python scripts/make_sample.py --input data/2019-Oct.csv --out data/sample.csv --every 100
"""
import argparse


def write_every_nth(src_path, dst_path, every):
    """Copy the header and data rows 0, every, 2*every, ...; return (kept, total) row counts."""
    kept = total = 0
    with open(src_path, "rb") as src, open(dst_path, "wb") as dst:
        dst.write(src.readline())  # header
        for line in src:
            if total % every == 0:
                dst.write(line)
                kept += 1
            total += 1
    return kept, total


def main():
    parser = argparse.ArgumentParser(description="Make an every-N-th-row sample of an event CSV")
    parser.add_argument("--input", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--every", type=int, default=100, help="keep one data row in this many")
    args = parser.parse_args()

    kept, total = write_every_nth(args.input, args.out, args.every)
    print(f"{args.out}: kept {kept} of {total} data rows (every {args.every}th)")


if __name__ == "__main__":
    main()

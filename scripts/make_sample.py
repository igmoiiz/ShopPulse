"""Write the header plus the first FRACTION of data rows of a CSV file (CLAUDE.md §2.2).

Lines are copied as raw bytes, so the sample is an exact prefix of the original file.

Usage:
    python scripts/make_sample.py --input data/2019-Oct.csv --out data/sample.csv --fraction 0.01
"""
import argparse


def count_data_rows(path):
    """Number of lines after the header."""
    with open(path, "rb") as f:
        return sum(1 for _ in f) - 1


def write_prefix(src_path, dst_path, rows):
    """Copy the header line and the next `rows` lines."""
    with open(src_path, "rb") as src, open(dst_path, "wb") as dst:
        dst.write(src.readline())  # header
        for _ in range(rows):
            line = src.readline()
            if not line:
                break
            dst.write(line)


def main():
    parser = argparse.ArgumentParser(description="Make a row-prefix sample of an event CSV")
    parser.add_argument("--input", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--fraction", type=float, default=0.01, help="share of data rows to keep")
    args = parser.parse_args()

    total = count_data_rows(args.input)
    rows = int(total * args.fraction)
    write_prefix(args.input, args.out, rows)
    print(f"{args.out}: first {rows} of {total} data rows ({args.fraction:.2%})")


if __name__ == "__main__":
    main()

"""Compare every CSV in two output directories byte for byte (CLAUDE.md §7.3).

Prints IDENTICAL, or for each differing file the first line that differs.
Exit code 0 if identical, 1 otherwise.

Usage:
    python scripts/compare.py out/baseline out/run1
"""
import sys
from itertools import zip_longest
from pathlib import Path


def first_difference(path_a, path_b):
    """Return (line_number, line_a, line_b) of the first differing line, or None if equal."""
    lines_a = path_a.read_bytes().split(b"\n")
    lines_b = path_b.read_bytes().split(b"\n")
    # zip_longest pads the shorter file, so a missing line also counts as a difference.
    pairs = zip_longest(lines_a, lines_b, fillvalue=b"<end of file>")
    for number, (a, b) in enumerate(pairs, start=1):
        if a != b:
            return number, a, b
    return None


def compare_dirs(dir_a, dir_b):
    """Return a list of problem descriptions; an empty list means identical."""
    dir_a, dir_b = Path(dir_a), Path(dir_b)
    names_a = {p.name for p in dir_a.glob("*.csv")}
    names_b = {p.name for p in dir_b.glob("*.csv")}
    problems = [f"{name}: only in {dir_a}" for name in sorted(names_a - names_b)]
    problems += [f"{name}: only in {dir_b}" for name in sorted(names_b - names_a)]

    for name in sorted(names_a & names_b):
        if (dir_a / name).read_bytes() == (dir_b / name).read_bytes():
            continue
        number, a, b = first_difference(dir_a / name, dir_b / name)
        problems.append(f"{name}: line {number} differs\n  {dir_a}: {a.decode()}\n  {dir_b}: {b.decode()}")
    if not names_a and not names_b:
        problems.append("no CSV files found in either directory")
    return problems


def main():
    if len(sys.argv) != 3:
        sys.exit("usage: python scripts/compare.py <dir_a> <dir_b>")
    problems = compare_dirs(sys.argv[1], sys.argv[2])
    if problems:
        print("\n".join(problems))
        print("DIFFERENT")
        sys.exit(1)
    print("IDENTICAL")


if __name__ == "__main__":
    main()

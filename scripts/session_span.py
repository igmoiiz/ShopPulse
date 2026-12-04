"""How many sessions would be split if the data were partitioned by time? (Part 1, design C)

Counts sessions whose events fall on more than one date or more than one hour.
Standard library only; reuses the baseline parser.

Usage:
    python scripts/session_span.py --input data/subset_10pct.csv
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from baseline.parse import parse_line  # noqa: E402
import config  # noqa: E402


def session_spans(path):
    """Return (sessions, sessions on >1 date, sessions on >1 hour)."""
    first_last = {}  # session -> [first (date, hour), last (date, hour)]
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.rstrip("\n")
            if line == config.HEADER:
                continue
            e = parse_line(line)
            if e is None or e.user_session == "":
                continue
            key = (e.date, e.hour)
            span = first_last.get(e.user_session)
            if span is None:
                first_last[e.user_session] = [key, key]
            else:
                span[0], span[1] = min(span[0], key), max(span[1], key)
    multi_date = sum(1 for a, b in first_last.values() if a[0] != b[0])
    multi_hour = sum(1 for a, b in first_last.values() if a != b)
    return len(first_last), multi_date, multi_hour


def main():
    parser = argparse.ArgumentParser(description="Sessions crossing date / hour boundaries")
    parser.add_argument("--input", required=True)
    args = parser.parse_args()
    sessions, multi_date, multi_hour = session_spans(args.input)
    print(f"sessions={sessions} cross_date={multi_date} ({multi_date / sessions:.3%}) "
          f"cross_hour={multi_hour} ({multi_hour / sessions:.3%})")


if __name__ == "__main__":
    main()

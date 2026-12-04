"""Parse and clean one line of the event log (CLAUDE.md §6.2).

Standard library only. The Spark job applies exactly the same rules,
so both implementations agree on which rows are clean and which are malformed.
"""
import calendar
import functools
import re
import time
from collections import namedtuple
from decimal import Decimal

import config

PRICE_PATTERN = re.compile(config.PRICE_RE)
ID_PATTERN = re.compile(config.ID_RE)
TIME_PATTERN = re.compile(config.TIME_RE)

# One clean event. Only the fields the analyses need are kept.
Event = namedtuple(
    "Event",
    "date hour ts event_type product_id category_code brand price_cents user_id user_session",
)


@functools.lru_cache(maxsize=None)
def day_start(date):
    """Epoch seconds at 00:00 UTC of 'YYYY-MM-DD'. Raises ValueError for impossible dates.

    Cached because a month of data has only ~30 distinct dates, and strptime is slow.
    """
    return calendar.timegm(time.strptime(date, "%Y-%m-%d"))


def parse_line(line):
    """Return an Event for a clean line, or None if the line is malformed.

    `line` must already have its trailing newline removed.
    """
    fields = line.split(",")
    if len(fields) != config.NUM_FIELDS:
        return None

    (event_time, event_type, product_id, _category_id,
     category_code, brand, price, user_id, user_session) = fields

    if not PRICE_PATTERN.match(price):
        return None
    if not ID_PATTERN.match(product_id) or not ID_PATTERN.match(user_id):
        return None
    if not TIME_PATTERN.match(event_time):
        return None

    date = event_time[0:10]
    try:
        midnight = day_start(date)
    except ValueError:  # e.g. month 13 or 30 February
        return None
    # TIME_RE has already checked that hour, minute and second are in range.
    hours, minutes, seconds = int(event_time[11:13]), int(event_time[14:16]), int(event_time[17:19])
    ts = midnight + hours * 3600 + minutes * 60 + seconds

    return Event(
        date=date,
        hour=event_time[11:13],
        ts=ts,
        event_type=event_type,
        product_id=int(product_id),
        category_code=category_code or config.UNKNOWN,
        brand=brand or config.UNKNOWN,
        # Decimal, never float: 0.1 + 0.2 must stay exact.
        price_cents=int(Decimal(price) * 100),
        user_id=int(user_id),
        user_session=user_session,  # "" means no session
    )

"""Shared constants for ShopPulse.

Both the baseline and the Spark job import from here, so the two
implementations always use the same thresholds and validation rules.
"""

# Header line of the Kaggle CSV files. A line equal to this is skipped.
HEADER = "event_time,event_type,product_id,category_id,category_code,brand,price,user_id,user_session"
NUM_FIELDS = 9

# Validation patterns (§6.2). We write [0-9] instead of \d because in Python
# \d also matches non-ASCII digits, while in Spark (Java) it does not.
PRICE_RE = r"^[0-9]{1,10}([.][0-9]{1,2})?$"
ID_RE = r"^[0-9]{1,18}$"  # at most 18 digits always fits in a 64-bit long
TIME_RE = r"^[0-9]{4}-[0-9]{2}-[0-9]{2} ([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]"

# Value used when category_code or brand is empty.
UNKNOWN = "unknown"

# Bot session rule (§5.6): views >= BOT_MIN_VIEWS and
# views * 60 >= BOT_VIEWS_PER_MIN * max(60, duration_s)
BOT_MIN_VIEWS = 300
BOT_VIEWS_PER_MIN = 30

# Dashboard only: "viewed but never bought" threshold (§5.4).
VIEWED_NOT_BOUGHT_MIN_VIEWS = 1000

# tiny.csv — hand-checked test input

35 data lines after the header: 27 clean rows and 8 malformed lines.
Tests run it with bot thresholds `--bot-min-views 5 --bot-views-per-min 3`.

| Session | What it tests |
|---|---|
| `sa` | Abandoned cart: carts products 100 and 200, never buys. Product 200 has an empty `category_code` (→ `unknown`). |
| `sb` | Cart then purchase (not abandoned). Contains an exact duplicate row (kept on purpose, §2.4) and a price with no decimals (`7`). |
| `sc` | Bot: 6 views in 50 s. User ids 13 and 12 → `user_id` = 12 (minimum). Empty `brand` (→ `unknown`). |
| `sd` | 5 views over 600 s: enough views but too slow → **not** a bot. |
| `se` | Purchase without a cart → not a cart session. |
| `sf` | Abandoned: carts product 100 twice (counts once) and 500; also a `remove_from_cart` event. |
| `sg` | Empty category and brand; one-decimal price `2.5`. |
| (none) | Two rows with empty `user_session`: used everywhere except abandonment and bots. |

Malformed lines (last 8): 8 fields, blank line, 10 fields, 3-decimal price,
text price, month 13, text user_id, quoted field containing a comma.

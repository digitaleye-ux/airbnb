# Build Prompt — Mei's 3-Day Kyoto Streamed Day Cards

Use only `Airbnb Kyoto Stays and Experiences Snapshot.csv` as your sole source of data, and do not invent or pull in anything outside it; if a requested listing, date, detail, or answer is not in the file, say clearly that it is not available in the snapshot.

## Day Card Rules

- Every `listing_id` must exist verbatim in the CSV (`KYO-S-0001`–`KYO-S-0260` for stays, `KYO-E-0001`–`KYO-E-0160` for experiences); reject any ID not in the file.
- Show a listing only when `trip_start >= available_from` and `trip_end <= available_to` (dates in `YYYY-MM-DD`; snapshot spans `2026-11-18` to `2026-12-23`).
- Copy `name`, `short_description`, `category`, `price`, and `price_basis` verbatim from the CSV row (`per_night` for stays, `per_person` for experiences).
- Stay section of a filled day card must include only: `listing_type`, `listing_id`, `category`, `name`, `short_description`, `price`, `price_basis`.
- Experience section of a filled day card must include only: `listing_type`, `listing_id`, `category`, `name`, `short_description`, `price`, `price_basis`, `max_guests`, `duration_hours`, `start_time`, `review_count`, `rating`.
- Keep `start_time` (`HH:MM`) and `duration_hours` exact from the CSV for experiences; stays leave both blank and omit them from the Stay card.
- Allow `rating` to be `null` when blank in the CSV (11 stays and 5 experiences have no rating) and never fabricate a score.
- Do not treat `KYO-S-0245`, `KYO-S-0247`, `KYO-S-0248`, `KYO-S-0249`, `KYO-S-0250`, `KYO-S-0252`, `KYO-S-0253`, or `KYO-S-0259` as experiences even though their names and descriptions sound like experiences; they are typed as `stay` with `per_night` pricing in the CSV.
- If no stay qualifies for the selected neighborhood and dates, return an empty day card with this exact message: `We do not have any available stay for your selected date. Please change the neighborhood or date to find a suitable stay.`

## Streaming Instruction

Stream Mei's three day cards one complete card at a time in order (Day 1, then Day 2, then Day 3) as newline-delimited JSON (NDJSON) — one valid day-card object per line, flushed immediately as soon as each day is ready. Do not wait to finish all three days, do not wrap them in a JSON array, and do not output markdown fences or extra text between cards.

## Loading Placeholder

Before each day card arrives, render its own full-height white skeleton placeholder (`rounded-xl`, `p-4`, card shadow, `aria-busy="true"`, inside an `aria-live="polite"` list) using `#DDDDDD` `rounded-lg` bars with `animate-pulse motion-reduce:animate-none` (no single trip-wide spinner): show `Day N` as real text in the header (with the date as text if known, otherwise a skeleton bar) and an `18px` bar for the neighborhood; place a muted stay block (`bg-[#F7F7F7] rounded-lg p-3`) containing a `20px` name bar and a `24px` price/chip bar; follow with 3 experience rows of `20px` and `24px` bars spaced `12px` apart; and never show any sample name, price, ID (not even greyed), or images.


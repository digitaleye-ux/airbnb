# Build Prompt — Kyoto Eval Streamed Day Cards

For every card, use `Kyoto Eval Listings, 14 December 2026 Snapshot.csv` as the sole source of data, do not invent or pull in anything outside it, and if a requested listing, date, detail, or answer is not in the file, say clearly that it is not available in the snapshot. Match each request's `Trip Start`, `Trip End`, `Guests`, and neighborhood against it (`trip_start >= available_from`, `trip_end <= available_to`, `max_guests >= Guests`, and exact `neighborhood` match).

## Day Card Rules

- Every `listing_id` must exist verbatim in `Kyoto Eval Listings, 14 December 2026 Snapshot.csv` (`KYO-S-0261`–`KYO-S-0301` for stays, `KYO-E-0161`–`KYO-E-0187` for experiences); reject any ID not in the file (including gaps inside those ranges).
- Show a listing only when `trip_start >= available_from` and `trip_end <= available_to` (dates in `YYYY-MM-DD`; snapshot spans `2026-12-15` to `2026-12-23`).
- Copy `name`, `short_description`, `category`, `price`, and `price_basis` verbatim from the CSV row (`per_night` for stays, `per_person` for experiences).
- Stay section of a filled day card must include only: `listing_type`, `listing_id`, `category`, `name`, `short_description`, `price`, `price_basis`.
- Experience section of a filled day card must include only: `listing_type`, `listing_id`, `category`, `name`, `short_description`, `price`, `price_basis`, `max_guests`, `duration_hours`, `start_time`, `review_count`, `rating`.
- Keep `start_time` (`HH:MM`) and `duration_hours` exact from the CSV for experiences; stays leave both blank and omit them from the Stay card.
- Allow `rating` to be `null` when blank in the CSV (1 stay has no rating) and never fabricate a score.
- If no stay qualifies for the selected neighborhood, guest count, and dates, return an empty day card with this exact message: `We do not have any available stay for your selected date. Please change the neighborhood or date to find a suitable stay.`

## Streaming Instruction

Stream the trip's day cards one complete card at a time in order (Day 1, then Day 2, then Day 3, etc.) as newline-delimited JSON (NDJSON) — one valid day-card object per line, flushed immediately as soon as each day is ready. Do not wait to finish all days, do not wrap them in a JSON array, and do not output markdown fences or extra text between cards.

## Loading Placeholder

Before each day card arrives, render its own full-height white skeleton placeholder (`rounded-xl`, `p-4`, card shadow, `aria-busy="true"`, inside an `aria-live="polite"` list) using `#DDDDDD` `rounded-lg` bars with `animate-pulse motion-reduce:animate-none` (no single trip-wide spinner): show `Day N` as real text in the header (with the date as text if known, otherwise a skeleton bar) and an `18px` bar for the neighborhood; place a muted stay block (`bg-[#F7F7F7] rounded-lg p-3`) containing a `20px` name bar and a `24px` price/chip bar; follow with 3 experience rows of `20px` and `24px` bars spaced `12px` apart; and never show any sample name, price, ID (not even greyed), or images.

## Deployment

Build this as a streaming chat page that Vercel can deploy, using a framework Vercel supports (such as Next.js App Router), and read `OPENROUTER_API_KEY` strictly from an environment variable rather than hardcoding it in the code.


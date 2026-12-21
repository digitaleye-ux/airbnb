# Airbnb Kyoto Stays and Experiences Snapshot — Zod Schema

Zod schema, validated sample day, prompt note, and Mei's three-day Kyoto cards (NDJSON) built strictly from `Airbnb Kyoto Stays and Experiences Snapshot.csv` as the only source of data.

## Key Prompt

> Read the file Airbnb Kyoto Stays and Experiences Snapshot and it's only source of data. Every stay and experience must have a listing_id that exists in the file. Reject any id that isn't there. Show a listing only if trip start is on or after available_from and trip end is on or before available_to. example: 2026-11-28  passes and 2026-11-22 fails. The empty card-message should be We do not have any available stay for your selected date. Please change the neighborhood or date to find a suitable stay.
>
> Stay section of the filled day card should show: listing_type, listing_id, category, name, short_description, price, price_basis.
>
> Experience section of the filled day card should show: listing_type, listing_id, category, name, short_description, price, price_basis, max_guests, duration_hours, start_time, review_count, rating.
>
> You need to build a Zod schema file and a sample day made from real ids in the file.

## Files

- `Airbnb Kyoto Stays and Experiences Snapshot.csv` — Sole source of data (420 listings: 260 stays, 160 experiences).
- `snapshot.ts` — RFC-4180 CSV parser loading the snapshot file.
- `schema.ts` — Zod schemas (`SnapshotRowSchema`, `StayCardSchema`, `ExperienceCardSchema`, `createDayCardSchema`) enforcing ID existence, snapshot field parity, date-window availability, and the required empty-card message.
- `sample-day.ts` — Sample Gion day built from real snapshot IDs (`KYO-S-0174`, `KYO-E-0130`, `KYO-E-0101`), plus verification checks for `2026-11-28` (pass), `2026-11-22` (fail / empty card), and unknown ID rejection (`KYO-S-9999`).
- `mei-days.ts` — Validates and generates Mei's 3-day Kyoto itinerary (`2026-11-28` to `2026-11-30`) across Gion, Higashiyama, and Arashiyama as newline-delimited JSON.
- `mei-three-day-cards.ndjson` — Mei's three schema-valid day cards (one complete JSON object per line, Day 1 → Day 2 → Day 3).
- `PROMPT.md` — Full prompt note including the sole-source rule, CSV-grounded day card rules, and NDJSON streaming instruction.
- `chat-route.ts` — Streaming chat route using Vercel AI SDK (`ai`) + `@openrouter/ai-sdk-provider` pointed at OpenRouter's free model (`OPENROUTER_MODEL`, default `openrouter/free`), reading `OPENROUTER_API_KEY` from local `.env` and validating each streamed NDJSON day card against `createDayCardSchema` before emitting it.
- `.env.example` — Template containing `OPENROUTER_API_KEY=` (`.env` itself is gitignored and never committed).

## Run Verification

```bash
npm install
npm run verify
npm run verify:mei
npm run chat
```

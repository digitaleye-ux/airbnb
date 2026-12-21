Design Systems component page for the Trip Chat itinerary day cards. It sets the tokens and the visual rules for the filled, empty and loading states, built in Tailwind CSS inside the AI Elements chat panel.

## Tokens

Cards run full width inside the chat panel and must stay readable at a 360px viewport. All spacing sits on a 4px grid. All text pairings below meet WCAG AA contrast (4.5:1 for body text) on both surfaces. Rausch #FF385C is below 4.5:1 for body-size text, so text set in Rausch uses Rausch text #E00B41. #FF385C stays the colour for fills, borders and focus rings.

| Token | Value | Tailwind |
|---|---|---|
| Primary action (Rausch) | #FF385C | `bg-[#FF385C]`, `ring-[#FF385C]` |
| Rausch text | #E00B41 | `text-[#E00B41]` |
| Text | #222222 | `text-[#222222]` |
| Secondary text | #6A6A6A | `text-[#6A6A6A]` |
| Border | #DDDDDD | `border-[#DDDDDD]` |
| Surface | #FFFFFF | `bg-white` |
| Muted surface | #F7F7F7 | `bg-[#F7F7F7]` |
| Day heading | 18/24 semibold | `text-[18px]/[24px] font-semibold` |
| Item name | 15/20 medium | `text-[15px]/[20px] font-medium` |
| Meta | 13/18 regular | `text-[13px]/[18px] font-normal` |
| ID chip | 12/16 monospace | `text-[12px]/[16px] font-mono` |
| Card padding | 16px | `p-4` |
| Between items in a card | 12px | `gap-3` |
| Between cards | 16px | `gap-4` |
| Card radius | 12px | `rounded-xl` |
| Chip radius | 8px | `rounded-lg` |
| Card shadow | 0 1px 2px rgba(0,0,0,0.08) | `shadow-[0_1px_2px_rgba(0,0,0,0.08)]` |

## Filled day card

The card is a white surface with the card radius and shadow, and no border. The order is fixed: header row, then neighborhood, then the stay block, then the experiences. The header row puts `Day N` on the left in the day heading style. The date sits on the right in meta style, secondary text, formatted as weekday, day and month, for example `Thu 10 Dec`. The neighborhood sits beneath the header in meta style, secondary text, exactly as it appears in the file (for example `Higashiyama`). The single stay comes first, in a muted-surface block with 8px radius and 12px padding (`rounded-lg p-3`). This keeps it visually apart from the experiences. The experiences follow as a plain list on the white surface, 12px apart, with no dividers and no section labels. There are at most 3 rows. When a day has fewer than 3, render only those rows and never an empty slot.

Every item has the same two-line layout. Line 1 is the name in the item name style. Line 2 holds the price on the left in meta style and the listing_id chip on the right. Names wrap and are never truncated. The cards carry no photos. The Kyoto file (airbnb_kyoto_stays_experiences.csv) holds no images, and stock imagery implies a place that may not exist. Names, prices and ids come straight from that file through the day card schema. No other fields are added.

| Element | Rule |
|---|---|
| Price | Halfwidth `¥` (U+00A5), comma thousands, no decimals, then a basis suffix. Note that `ja-JP` number formatting outputs fullwidth `￥` and must not be used. |
| `price_basis: per_night` | `¥18,500 / night` |
| `price_basis: per_person` | `¥6,000 / person` |
| listing_id chip | ID chip type, secondary text, 1px #DDDDDD border, white fill (also inside the muted stay block), `rounded-lg px-2 py-1`, 24px tall |
| listing_id text | Exactly as in the file, for example `KYO-S-0142` or `KYO-E-0037`. Uppercase, never shortened or prefixed. |

## Empty day card

The empty card keeps the same footprint as a filled card: full width, 16px padding, 12px radius. Its header row is identical (`Day N` on the left, `Thu 10 Dec` on the right), so the itinerary still reads as one day-by-day sequence. Everything else marks it as different:

- **Frame:** a 1px dashed #DDDDDD border (`border border-dashed border-[#DDDDDD]`) on the muted surface, with no shadow.
- **What it leaves out:** no imagery, no grey "fake listing" rows, no chips, and no icons of temples, shrines or buildings.
- **Message:** one short line in 15/20 regular, #222222, stating that nothing in the file fits this day. A bare "No results" is not acceptable.
- **Action:** exactly one next-step action, styled as a primary text button.
  - Label: 15/20 semibold in Rausch text #E00B41.
  - Focus ring: 2px #FF385C (`focus-visible:ring-2`).
  - Hit area: at least 44px tall.

The next-step wording comes from the approved list owned by Trust & Safety (Omar Haddad). These notes set only its visual treatment.

## Loading placeholder

Each trip day that has not streamed in yet gets its own placeholder, in order. A single spinner for the whole trip is not used. The placeholder uses the filled card frame (white, 12px radius, shadow, 16px padding). It is drawn at full layout: a stay block plus 3 experience rows, using the same line heights. This keeps its height matched to a filled card, about 338px at 360px with single-line names, so nothing jumps when the real card replaces it.

| Part | Rule |
|---|---|
| Day label | `Day N` shown as real text in the day heading style. The date shows as text when known, otherwise as a skeleton bar. |
| Neighborhood | Skeleton bar 18px tall |
| Stay block | Muted block as on the filled card, with bars at 20px (name) and 24px (price/chip row) |
| Experience rows | 3 rows of bars at 20px and 24px, 12px apart |
| Bar colour | #DDDDDD, `rounded-lg` |
| Motion | `animate-pulse motion-reduce:animate-none` |
| Content | Never a sample name, price or id, not even greyed |
| Busy state | `aria-busy="true"` on each placeholder, removed when its card arrives |
| Announcements | The card list sits in an `aria-live="polite"` region, so each card is announced as it replaces its placeholder |
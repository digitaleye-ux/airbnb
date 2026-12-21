import type {
  DayCard,
  ExperienceCard,
  FilledDayCard as FilledDayCardData,
  StayCard,
} from "../../lib/day-card-types.ts";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function formatDayDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return `${WEEKDAYS[utcDate.getUTCDay()]} ${day} ${MONTHS[month - 1]}`;
}

/**
 * Formats integer JPY prices with halfwidth Yen sign (U+00A5),
 * comma thousands, no decimals, and the basis suffix.
 * Never uses ja-JP Intl formatting (which emits fullwidth ￥).
 */
export function formatPrice(
  price: number,
  priceBasis: StayCard["price_basis"] | ExperienceCard["price_basis"]
): string {
  const rounded = Math.round(price);
  const withCommas = rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const suffix = priceBasis === "per_night" ? "night" : "person";
  return `\u00A5${withCommas} / ${suffix}`;
}

export interface DayCardItemProps {
  name: string;
  price: number;
  price_basis: StayCard["price_basis"] | ExperienceCard["price_basis"];
  listing_id: string;
}

export interface FilledDayCardProps {
  dayNumber: number;
  card: FilledDayCardData;
}

function DayCardItem({ name, price, price_basis, listing_id }: DayCardItemProps) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-[15px]/[20px] font-medium text-[#222222] break-words">
        {name}
      </p>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px]/[18px] font-normal text-[#6A6A6A]">
          {formatPrice(price, price_basis)}
        </span>
        <span className="inline-flex h-6 shrink-0 items-center rounded-lg border border-[#DDDDDD] bg-white px-2 py-1 font-mono text-[12px]/[16px] text-[#6A6A6A]">
          {listing_id.toUpperCase()}
        </span>
      </div>
    </div>
  );
}

export function FilledDayCard({ dayNumber, card }: FilledDayCardProps) {
  const experiences = card.experiences.slice(0, 3);

  return (
    <article
      className="w-full rounded-xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
      aria-label={`Day ${dayNumber}`}
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-[18px]/[24px] font-semibold text-[#222222]">
              Day {dayNumber}
            </h2>
            <time
              dateTime={card.date}
              className="text-[13px]/[18px] font-normal text-[#6A6A6A]"
            >
              {formatDayDate(card.date)}
            </time>
          </div>
          <p className="text-[13px]/[18px] font-normal text-[#6A6A6A]">
            {card.neighborhood}
          </p>
        </div>

        <div className="rounded-lg bg-[#F7F7F7] p-3">
          <DayCardItem
            name={card.stay.name}
            price={card.stay.price}
            price_basis={card.stay.price_basis}
            listing_id={card.stay.listing_id}
          />
        </div>

        {experiences.length > 0 && (
          <div className="flex flex-col gap-3">
            {experiences.map((exp) => (
              <DayCardItem
                key={exp.listing_id}
                name={exp.name}
                price={exp.price}
                price_basis={exp.price_basis}
                listing_id={exp.listing_id}
              />
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

export interface DayCardSkeletonProps {
  dayNumber: number;
  date?: string;
}

export function DayCardSkeleton({ dayNumber, date }: DayCardSkeletonProps) {
  return (
    <article
      className="w-full rounded-xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
      aria-busy="true"
      aria-label={`Loading Day ${dayNumber}`}
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[18px]/[24px] font-semibold text-[#222222]">
              Day {dayNumber}
            </h2>
            {date ? (
              <time
                dateTime={date}
                className="text-[13px]/[18px] font-normal text-[#6A6A6A]"
              >
                {formatDayDate(date)}
              </time>
            ) : (
              <div
                aria-hidden="true"
                className="h-[18px] w-20 animate-pulse rounded-lg bg-[#DDDDDD] motion-reduce:animate-none"
              />
            )}
          </div>
          <div
            aria-hidden="true"
            className="h-[18px] w-28 animate-pulse rounded-lg bg-[#DDDDDD] motion-reduce:animate-none"
          />
        </div>

        <div className="flex flex-col gap-1 rounded-lg bg-[#F7F7F7] p-3">
          <div
            aria-hidden="true"
            className="h-[20px] w-3/4 animate-pulse rounded-lg bg-[#DDDDDD] motion-reduce:animate-none"
          />
          <div
            aria-hidden="true"
            className="h-[24px] w-full animate-pulse rounded-lg bg-[#DDDDDD] motion-reduce:animate-none"
          />
        </div>

        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex flex-col gap-1">
              <div
                aria-hidden="true"
                className="h-[20px] w-4/5 animate-pulse rounded-lg bg-[#DDDDDD] motion-reduce:animate-none"
              />
              <div
                aria-hidden="true"
                className="h-[24px] w-full animate-pulse rounded-lg bg-[#DDDDDD] motion-reduce:animate-none"
              />
            </div>
          ))}
        </div>
      </div>
    </article>
  );
}

export type AnyDayCard = DayCard;
export default FilledDayCard;

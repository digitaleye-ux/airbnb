import {
  EMPTY_STAY_MESSAGE,
  type EmptyDayCard as EmptyDayCardData,
} from "../../lib/day-card-types.ts";
import { formatDayDate } from "./FilledDayCard.tsx";

export interface EmptyDayCardProps {
  dayNumber: number;
  card: EmptyDayCardData;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyDayCard({
  dayNumber,
  card,
  actionLabel = "Change neighborhood or date",
  onAction,
}: EmptyDayCardProps) {
  return (
    <article
      className="w-full rounded-xl border border-dashed border-[#DDDDDD] bg-[#F7F7F7] p-4"
      aria-label={`Day ${dayNumber}`}
    >
      <div className="flex flex-col gap-3">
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

        <p className="text-[15px]/[20px] font-normal text-[#222222]">
          {card.message || EMPTY_STAY_MESSAGE}
        </p>

        <div>
          <button
            type="button"
            onClick={onAction}
            className="inline-flex min-h-[44px] items-center rounded-lg text-[15px]/[20px] font-semibold text-[#E00B41] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF385C]"
          >
            {actionLabel}
          </button>
        </div>
      </div>
    </article>
  );
}

export default EmptyDayCard;

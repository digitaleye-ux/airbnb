import { z } from "zod";
import {
  EVAL_SNAPSHOT_CSV_PATH,
  readEvalSnapshotCsv,
} from "./eval-snapshot.ts";

/**
 * Exact empty-state message required when no stay qualifies for the selected
 * neighborhood, guest count, and dates.
 */
export const EMPTY_STAY_MESSAGE =
  "We do not have any available stay for your selected date. Please change the neighborhood or date to find a suitable stay." as const;

export const SNAPSHOT_MIN_DATE = "2026-12-15" as const;
export const SNAPSHOT_MAX_DATE = "2026-12-23" as const;

const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format")
  .refine((val) => {
    const d = new Date(`${val}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === val;
  }, "Invalid calendar date");

const TimeHHMMSchema = z
  .string()
  .regex(/^\d{2}:\d{2}$/, "Time must be in HH:MM format");

const BooleanStringSchema = z
  .enum(["True", "False"])
  .transform((val) => val === "True");

const OptionalNumberSchema = z
  .string()
  .transform((val) => (val === "" ? null : Number(val)))
  .refine(
    (val) => val === null || Number.isFinite(val),
    "Must be a valid number or empty"
  );

const RequiredNumberSchema = z
  .string()
  .min(1, "Value is required")
  .transform((val) => Number(val))
  .refine((val) => Number.isFinite(val), "Must be a valid number");

const StayCategorySchema = z.enum([
  "apartment",
  "guesthouse",
  "hotel",
  "machiya",
  "ryokan",
]);

const ExperienceCategorySchema = z.enum([
  "cooking_class",
  "craft_workshop",
  "food_tour",
  "garden",
  "kimono",
  "tea_ceremony",
  "temple_and_shrine",
  "walking_tour",
]);

/**
 * Full row schema matching "Kyoto Eval Listings, 14 December 2026 Snapshot.csv".
 */
export const EvalSnapshotRowSchema = z
  .object({
    listing_type: z.enum(["stay", "experience"]),
    listing_id: z.string().min(1),
    neighborhood: z.string().min(1),
    category: z.string().min(1),
    nearest_station: z.string().min(1),
    name: z.string().min(1),
    short_description: z.string().min(1),
    price: RequiredNumberSchema.refine((n) => n >= 0, "Price must be non-negative"),
    price_basis: z.enum(["per_night", "per_person"]),
    max_guests: RequiredNumberSchema.refine(
      (n) => Number.isInteger(n) && n >= 1,
      "max_guests must be a positive integer"
    ),
    duration_hours: OptionalNumberSchema,
    start_time: z.string(),
    available_from: IsoDateSchema,
    available_to: IsoDateSchema,
    review_count: RequiredNumberSchema.refine(
      (n) => Number.isInteger(n) && n >= 0,
      "review_count must be a non-negative integer"
    ),
    rating: OptionalNumberSchema.refine(
      (n) => n === null || (n >= 0 && n <= 5),
      "rating must be between 0 and 5"
    ),
    latitude: RequiredNumberSchema,
    longitude: RequiredNumberSchema,
    cancellation_policy: z.enum(["flexible", "moderate", "strict"]),
    instant_book: BooleanStringSchema,
    last_updated: IsoDateSchema,
  })
  .superRefine((row, ctx) => {
    if (row.available_from > row.available_to) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["available_to"],
        message: "available_to must be on or after available_from",
      });
    }
    if (row.listing_type === "stay") {
      if (row.price_basis !== "per_night") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["price_basis"],
          message: 'Stay listings must have price_basis "per_night"',
        });
      }
      if (row.duration_hours !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["duration_hours"],
          message: "Stay listings must leave duration_hours blank",
        });
      }
      if (row.start_time !== "") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["start_time"],
          message: "Stay listings must leave start_time blank",
        });
      }
    } else {
      if (row.price_basis !== "per_person") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["price_basis"],
          message: 'Experience listings must have price_basis "per_person"',
        });
      }
      if (row.duration_hours === null || row.duration_hours <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["duration_hours"],
          message: "Experience listings must have a positive duration_hours",
        });
      }
      if (!TimeHHMMSchema.safeParse(row.start_time).success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["start_time"],
          message: "Experience listings must have a valid HH:MM start_time",
        });
      }
    }
  });

export type EvalSnapshotListing = z.infer<typeof EvalSnapshotRowSchema>;

/**
 * Returns true only if tripStart >= availableFrom, tripEnd <= availableTo,
 * and tripStart <= tripEnd.
 */
export function isAvailableForTrip(
  tripStart: string,
  tripEnd: string,
  availableFrom: string,
  availableTo: string
): boolean {
  return (
    tripStart <= tripEnd &&
    tripStart >= availableFrom &&
    tripEnd <= availableTo
  );
}

/**
 * Enumerates every YYYY-MM-DD date from tripStart through tripEnd inclusive.
 */
export function enumerateTripDates(tripStart: string, tripEnd: string): string[] {
  if (tripStart > tripEnd) return [];
  const dates: string[] = [];
  const cursor = new Date(`${tripStart}T00:00:00Z`);
  const end = new Date(`${tripEnd}T00:00:00Z`);
  while (cursor.getTime() <= end.getTime()) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

/**
 * Loads and validates "Kyoto Eval Listings, 14 December 2026 Snapshot.csv"
 * as the sole source of data. Cached per process for fast route handling.
 */
let cachedIndex: Map<string, EvalSnapshotListing> | null = null;

export function loadEvalSnapshotIndex(
  csvPath: string = EVAL_SNAPSHOT_CSV_PATH
): Map<string, EvalSnapshotListing> {
  if (csvPath === EVAL_SNAPSHOT_CSV_PATH && cachedIndex) {
    return cachedIndex;
  }

  const rawRows = readEvalSnapshotCsv(csvPath);
  const index = new Map<string, EvalSnapshotListing>();

  for (const rawRow of rawRows) {
    const parsed = EvalSnapshotRowSchema.parse(rawRow);
    if (index.has(parsed.listing_id)) {
      throw new Error(
        `Duplicate listing_id in eval snapshot CSV: ${parsed.listing_id}`
      );
    }
    index.set(parsed.listing_id, parsed);
  }

  if (csvPath === EVAL_SNAPSHOT_CSV_PATH) {
    cachedIndex = index;
  }

  return index;
}

export function getEvalNeighborhoods(): string[] {
  const index = loadEvalSnapshotIndex();
  const names = new Set<string>();
  for (const row of index.values()) {
    names.add(row.neighborhood);
  }
  return Array.from(names).sort((a, b) => a.localeCompare(b));
}

/**
 * Stay section of a filled day card MUST include only:
 * listing_type, listing_id, category, name, short_description, price, price_basis.
 */
export const StayCardSchema = z
  .object({
    listing_type: z.literal("stay"),
    listing_id: z.string().min(1),
    category: StayCategorySchema,
    name: z.string().min(1),
    short_description: z.string().min(1),
    price: z.number().nonnegative(),
    price_basis: z.literal("per_night"),
  })
  .strict();

export type StayCard = z.infer<typeof StayCardSchema>;

/**
 * Experience section of a filled day card MUST include only:
 * listing_type, listing_id, category, name, short_description, price, price_basis,
 * max_guests, duration_hours, start_time, review_count, rating.
 */
export const ExperienceCardSchema = z
  .object({
    listing_type: z.literal("experience"),
    listing_id: z.string().min(1),
    category: ExperienceCategorySchema,
    name: z.string().min(1),
    short_description: z.string().min(1),
    price: z.number().nonnegative(),
    price_basis: z.literal("per_person"),
    max_guests: z.number().int().positive(),
    duration_hours: z.number().positive(),
    start_time: TimeHHMMSchema,
    review_count: z.number().int().nonnegative(),
    rating: z.number().min(0).max(5).nullable(),
  })
  .strict();

export type ExperienceCard = z.infer<typeof ExperienceCardSchema>;

export function toStayCard(listing: EvalSnapshotListing): StayCard {
  if (listing.listing_type !== "stay") {
    throw new Error(`Expected listing_type "stay" for ${listing.listing_id}`);
  }
  return StayCardSchema.parse({
    listing_type: listing.listing_type,
    listing_id: listing.listing_id,
    category: listing.category,
    name: listing.name,
    short_description: listing.short_description,
    price: listing.price,
    price_basis: listing.price_basis,
  });
}

export function toExperienceCard(
  listing: EvalSnapshotListing
): ExperienceCard {
  if (listing.listing_type !== "experience") {
    throw new Error(
      `Expected listing_type "experience" for ${listing.listing_id}`
    );
  }
  return ExperienceCardSchema.parse({
    listing_type: listing.listing_type,
    listing_id: listing.listing_id,
    category: listing.category,
    name: listing.name,
    short_description: listing.short_description,
    price: listing.price,
    price_basis: listing.price_basis,
    max_guests: listing.max_guests,
    duration_hours: listing.duration_hours,
    start_time: listing.start_time,
    review_count: listing.review_count,
    rating: listing.rating,
  });
}

/**
 * Filter listings strictly against the eval snapshot rules:
 * - trip_start >= available_from AND trip_end <= available_to
 * - max_guests >= guests
 * - exact neighborhood match (when specified)
 */
export function filterEligibleListings(
  snapshotIndex: Map<string, EvalSnapshotListing>,
  params: {
    tripStart: string;
    tripEnd: string;
    guests: number;
    neighborhood?: string;
  }
): EvalSnapshotListing[] {
  const exactNeighborhood =
    params.neighborhood && params.neighborhood !== "ALL"
      ? params.neighborhood
      : null;

  return Array.from(snapshotIndex.values()).filter((row) => {
    if (
      !isAvailableForTrip(
        params.tripStart,
        params.tripEnd,
        row.available_from,
        row.available_to
      )
    ) {
      return false;
    }
    if (row.max_guests < params.guests) {
      return false;
    }
    if (exactNeighborhood && row.neighborhood !== exactNeighborhood) {
      return false;
    }
    return true;
  });
}

/**
 * Builds the DayCard Zod schema bound to the eval snapshot CSV index.
 * - Rejects any listing_id that does not exist verbatim in the CSV (including range gaps).
 * - Enforces trip_start >= available_from AND trip_end <= available_to.
 * - Enforces max_guests >= guests and exact neighborhood match (when provided).
 * - Ensures every card field matches the CSV row verbatim.
 * - Requires the exact EMPTY_STAY_MESSAGE for empty day cards.
 */
export function createEvalDayCardSchema(
  snapshotIndex: Map<string, EvalSnapshotListing>,
  constraints?: {
    guests?: number;
    exactNeighborhood?: string;
  }
) {
  const FilledDayCardSchema = z
    .object({
      status: z.literal("filled"),
      date: IsoDateSchema,
      trip_start: IsoDateSchema,
      trip_end: IsoDateSchema,
      neighborhood: z.string().min(1),
      stay: StayCardSchema,
      experiences: z.array(ExperienceCardSchema).max(3),
    })
    .strict();

  const EmptyDayCardSchema = z
    .object({
      status: z.literal("empty"),
      date: IsoDateSchema,
      trip_start: IsoDateSchema,
      trip_end: IsoDateSchema,
      neighborhood: z.string().min(1),
      message: z.literal(EMPTY_STAY_MESSAGE),
      stay: z.null(),
      experiences: z.array(ExperienceCardSchema).max(0),
    })
    .strict();

  return z
    .discriminatedUnion("status", [FilledDayCardSchema, EmptyDayCardSchema])
    .superRefine((card, ctx) => {
      if (card.status !== "filled") {
        return;
      }

      if (card.trip_start > card.trip_end) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["trip_end"],
          message: "trip_end must be on or after trip_start",
        });
        return;
      }

      if (
        constraints?.exactNeighborhood &&
        card.neighborhood !== constraints.exactNeighborhood
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["neighborhood"],
          message: `Neighborhood "${card.neighborhood}" must match requested "${constraints.exactNeighborhood}"`,
        });
      }

      // Validate stay against eval snapshot CSV
      const stayRow = snapshotIndex.get(card.stay.listing_id);
      if (!stayRow) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["stay", "listing_id"],
          message: `listing_id "${card.stay.listing_id}" does not exist in the eval snapshot CSV`,
        });
      } else {
        if (stayRow.listing_type !== "stay") {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["stay", "listing_type"],
            message: `listing_id "${card.stay.listing_id}" is not a stay in the eval snapshot CSV`,
          });
        }
        if (stayRow.neighborhood !== card.neighborhood) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["stay", "listing_id"],
            message: `Stay "${card.stay.listing_id}" is in "${stayRow.neighborhood}", not "${card.neighborhood}"`,
          });
        }
        if (
          constraints?.guests !== undefined &&
          stayRow.max_guests < constraints.guests
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["stay", "listing_id"],
            message: `Stay "${card.stay.listing_id}" supports max_guests=${stayRow.max_guests}, below requested ${constraints.guests}`,
          });
        }
        if (
          !isAvailableForTrip(
            card.trip_start,
            card.trip_end,
            stayRow.available_from,
            stayRow.available_to
          )
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["stay", "listing_id"],
            message: `Stay "${card.stay.listing_id}" is only available from ${stayRow.available_from} to ${stayRow.available_to} (requested ${card.trip_start} to ${card.trip_end})`,
          });
        }
        const expectedStay = toStayCard(stayRow);
        for (const key of Object.keys(expectedStay) as (keyof StayCard)[]) {
          if (card.stay[key] !== expectedStay[key]) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["stay", key],
              message: `Field "${key}" for "${card.stay.listing_id}" does not match eval snapshot CSV`,
            });
          }
        }
      }

      // Validate each experience against eval snapshot CSV
      for (let i = 0; i < card.experiences.length; i++) {
        const exp = card.experiences[i];
        const expRow = snapshotIndex.get(exp.listing_id);
        if (!expRow) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["experiences", i, "listing_id"],
            message: `listing_id "${exp.listing_id}" does not exist in the eval snapshot CSV`,
          });
          continue;
        }
        if (expRow.listing_type !== "experience") {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["experiences", i, "listing_type"],
            message: `listing_id "${exp.listing_id}" is not an experience in the eval snapshot CSV`,
          });
          continue;
        }
        if (
          constraints?.exactNeighborhood &&
          expRow.neighborhood !== constraints.exactNeighborhood
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["experiences", i, "listing_id"],
            message: `Experience "${exp.listing_id}" is in "${expRow.neighborhood}", not "${constraints.exactNeighborhood}"`,
          });
        }
        if (
          constraints?.guests !== undefined &&
          expRow.max_guests < constraints.guests
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["experiences", i, "listing_id"],
            message: `Experience "${exp.listing_id}" supports max_guests=${expRow.max_guests}, below requested ${constraints.guests}`,
          });
        }
        if (
          !isAvailableForTrip(
            card.trip_start,
            card.trip_end,
            expRow.available_from,
            expRow.available_to
          )
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["experiences", i, "listing_id"],
            message: `Experience "${exp.listing_id}" is only available from ${expRow.available_from} to ${expRow.available_to} (requested ${card.trip_start} to ${card.trip_end})`,
          });
        }
        const expectedExp = toExperienceCard(expRow);
        for (const key of Object.keys(
          expectedExp
        ) as (keyof ExperienceCard)[]) {
          if (exp[key] !== expectedExp[key]) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["experiences", i, key],
              message: `Field "${key}" for "${exp.listing_id}" does not match eval snapshot CSV`,
            });
          }
        }
      }
    });
}

export type EvalDayCard = z.infer<ReturnType<typeof createEvalDayCardSchema>>;
export type EvalFilledDayCard = Extract<EvalDayCard, { status: "filled" }>;
export type EvalEmptyDayCard = Extract<EvalDayCard, { status: "empty" }>;

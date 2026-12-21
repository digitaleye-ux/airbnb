import { z } from "zod";
import { readRawSnapshotCsv, SNAPSHOT_CSV_PATH } from "./snapshot.ts";

/**
 * Exact empty-state message required when no stay is available for the selected date/neighborhood.
 */
export const EMPTY_STAY_MESSAGE =
  "We do not have any available stay for your selected date. Please change the neighborhood or date to find a suitable stay." as const;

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
  .refine((val) => val === null || Number.isFinite(val), "Must be a valid number or empty");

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
 * Full row schema matching "Airbnb Kyoto Stays and Experiences Snapshot.csv".
 */
export const SnapshotRowSchema = z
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

export type SnapshotListing = z.infer<typeof SnapshotRowSchema>;

/**
 * Returns true only if tripStart is on or after availableFrom
 * AND tripEnd is on or before availableTo (and tripStart <= tripEnd).
 */
export function isAvailableForTrip(
  tripStart: string,
  tripEnd: string,
  availableFrom: string,
  availableTo: string
): boolean {
  return tripStart <= tripEnd && tripStart >= availableFrom && tripEnd <= availableTo;
}

/**
 * Loads and validates the snapshot CSV as the sole source of data.
 * Returns a Map keyed by listing_id.
 */
export function loadSnapshotIndex(
  csvPath: string = SNAPSHOT_CSV_PATH
): Map<string, SnapshotListing> {
  const rawRows = readRawSnapshotCsv(csvPath);
  const index = new Map<string, SnapshotListing>();

  for (let i = 0; i < rawRows.length; i++) {
    const parsed = SnapshotRowSchema.parse(rawRows[i]);
    if (index.has(parsed.listing_id)) {
      throw new Error(`Duplicate listing_id in snapshot CSV: ${parsed.listing_id}`);
    }
    index.set(parsed.listing_id, parsed);
  }

  return index;
}

/**
 * Fields displayed in the Stay section of a filled day card:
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
 * Fields displayed in the Experience section of a filled day card:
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

/**
 * Converts a verified snapshot stay row into the exact StayCard shape.
 */
export function toStayCard(listing: SnapshotListing): StayCard {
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

/**
 * Converts a verified snapshot experience row into the exact ExperienceCard shape.
 */
export function toExperienceCard(listing: SnapshotListing): ExperienceCard {
  if (listing.listing_type !== "experience") {
    throw new Error(`Expected listing_type "experience" for ${listing.listing_id}`);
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
 * Builds the DayCard Zod schema bound to the snapshot CSV index.
 * - Rejects any listing_id that does not exist in the snapshot CSV.
 * - Enforces trip_start >= available_from AND trip_end <= available_to.
 * - Ensures card fields match the snapshot row exactly (sole source of data).
 * - Requires the exact EMPTY_STAY_MESSAGE for empty day cards.
 */
export function createDayCardSchema(snapshotIndex: Map<string, SnapshotListing>) {
  const FilledDayCardSchema = z
    .object({
      status: z.literal("filled"),
      date: IsoDateSchema,
      trip_start: IsoDateSchema,
      trip_end: IsoDateSchema,
      neighborhood: z.string().min(1),
      stay: StayCardSchema,
      experiences: z.array(ExperienceCardSchema),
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

      // Validate stay against snapshot CSV
      const stayRow = snapshotIndex.get(card.stay.listing_id);
      if (!stayRow) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["stay", "listing_id"],
          message: `listing_id "${card.stay.listing_id}" does not exist in the snapshot CSV`,
        });
      } else {
        if (stayRow.listing_type !== "stay") {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["stay", "listing_type"],
            message: `listing_id "${card.stay.listing_id}" is not a stay in the snapshot CSV`,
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
              message: `Field "${key}" for "${card.stay.listing_id}" does not match snapshot CSV`,
            });
          }
        }
      }

      // Validate each experience against snapshot CSV
      for (let i = 0; i < card.experiences.length; i++) {
        const exp = card.experiences[i];
        const expRow = snapshotIndex.get(exp.listing_id);
        if (!expRow) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["experiences", i, "listing_id"],
            message: `listing_id "${exp.listing_id}" does not exist in the snapshot CSV`,
          });
          continue;
        }
        if (expRow.listing_type !== "experience") {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["experiences", i, "listing_type"],
            message: `listing_id "${exp.listing_id}" is not an experience in the snapshot CSV`,
          });
          continue;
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
        for (const key of Object.keys(expectedExp) as (keyof ExperienceCard)[]) {
          if (exp[key] !== expectedExp[key]) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["experiences", i, key],
              message: `Field "${key}" for "${exp.listing_id}" does not match snapshot CSV`,
            });
          }
        }
      }
    });
}

export type DayCard = z.infer<ReturnType<typeof createDayCardSchema>>;
export type FilledDayCard = Extract<DayCard, { status: "filled" }>;
export type EmptyDayCard = Extract<DayCard, { status: "empty" }>;

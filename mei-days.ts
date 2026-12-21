import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createDayCardSchema,
  loadSnapshotIndex,
  toExperienceCard,
  toStayCard,
  type FilledDayCard,
} from "./schema.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const NDJSON_OUTPUT_PATH = path.join(__dirname, "mei-three-day-cards.ndjson");

const TRIP_START = "2026-11-28";
const TRIP_END = "2026-11-30";

// Excluded stay IDs whose CSV names/descriptions read like experiences
const MISNAMED_STAY_IDS = new Set([
  "KYO-S-0245",
  "KYO-S-0247",
  "KYO-S-0248",
  "KYO-S-0249",
  "KYO-S-0250",
  "KYO-S-0252",
  "KYO-S-0253",
  "KYO-S-0259",
]);

const snapshotIndex = loadSnapshotIndex();
const DayCardSchema = createDayCardSchema(snapshotIndex);

function requireListing(listingId: string) {
  if (MISNAMED_STAY_IDS.has(listingId)) {
    throw new Error(`Refusing misnamed stay ID: ${listingId}`);
  }
  const row = snapshotIndex.get(listingId);
  if (!row) {
    throw new Error(`listing_id "${listingId}" not found in snapshot CSV`);
  }
  return row;
}

const meiItinerary = [
  {
    date: "2026-11-28",
    neighborhood: "Gion",
    stayId: "KYO-S-0174",
    experienceIds: ["KYO-E-0130", "KYO-E-0101"],
  },
  {
    date: "2026-11-29",
    neighborhood: "Higashiyama",
    stayId: "KYO-S-0019",
    experienceIds: ["KYO-E-0016", "KYO-E-0011"],
  },
  {
    date: "2026-11-30",
    neighborhood: "Arashiyama",
    stayId: "KYO-S-0026",
    experienceIds: ["KYO-E-0028", "KYO-E-0008"],
  },
];

export const meiThreeDayCards: FilledDayCard[] = meiItinerary.map((day) => {
  const stay = requireListing(day.stayId);
  const experiences = day.experienceIds.map((id) => toExperienceCard(requireListing(id)));

  return DayCardSchema.parse({
    status: "filled",
    date: day.date,
    trip_start: TRIP_START,
    trip_end: TRIP_END,
    neighborhood: day.neighborhood,
    stay: toStayCard(stay),
    experiences,
  }) as FilledDayCard;
});

// Write as NDJSON (one complete, schema-valid day card per line in order: Day 1, Day 2, Day 3)
const ndjsonLines = meiThreeDayCards.map((card) => JSON.stringify(card));
fs.writeFileSync(NDJSON_OUTPUT_PATH, `${ndjsonLines.join("\n")}\n`, "utf-8");

// Emit each day card line-by-line (streamed order)
for (const line of ndjsonLines) {
  process.stdout.write(`${line}\n`);
}

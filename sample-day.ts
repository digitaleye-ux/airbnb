import {
  createDayCardSchema,
  EMPTY_STAY_MESSAGE,
  loadSnapshotIndex,
  toExperienceCard,
  toStayCard,
  type EmptyDayCard,
  type FilledDayCard,
} from "./schema.ts";

const snapshotIndex = loadSnapshotIndex();
const DayCardSchema = createDayCardSchema(snapshotIndex);

function requireListing(listingId: string) {
  const row = snapshotIndex.get(listingId);
  if (!row) {
    throw new Error(`listing_id "${listingId}" not found in snapshot CSV`);
  }
  return row;
}

// Real IDs from "Airbnb Kyoto Stays and Experiences Snapshot.csv" (all in Gion):
// - KYO-S-0174: available 2026-11-28 to 2026-12-16
// - KYO-E-0130: available 2026-11-28 to 2026-12-19 (start_time 10:00, 2.0h)
// - KYO-E-0101: available 2026-11-27 to 2026-12-20 (start_time 17:00, 2.5h)
const sampleStay = requireListing("KYO-S-0174");
const sampleMorningExp = requireListing("KYO-E-0130");
const sampleEveningExp = requireListing("KYO-E-0101");

/**
 * Valid filled day card for 2026-11-28 (passes available_from <= trip_start and trip_end <= available_to).
 */
export const sampleFilledDay: FilledDayCard = DayCardSchema.parse({
  status: "filled",
  date: "2026-11-28",
  trip_start: "2026-11-28",
  trip_end: "2026-11-28",
  neighborhood: "Gion",
  stay: toStayCard(sampleStay),
  experiences: [toExperienceCard(sampleMorningExp), toExperienceCard(sampleEveningExp)],
}) as FilledDayCard;

/**
 * Empty day card for 2026-11-22 (fails availability check for KYO-S-0174, KYO-E-0130, KYO-E-0101).
 */
export const sampleEmptyDay: EmptyDayCard = DayCardSchema.parse({
  status: "empty",
  date: "2026-11-22",
  trip_start: "2026-11-22",
  trip_end: "2026-11-22",
  neighborhood: "Gion",
  message: EMPTY_STAY_MESSAGE,
  stay: null,
  experiences: [],
}) as EmptyDayCard;

// --- Verification checks ---
console.log(`Loaded ${snapshotIndex.size} listings from snapshot CSV.`);

console.log("\n1. Filled day card (2026-11-28) — PASS:");
console.log(JSON.stringify(sampleFilledDay, null, 2));

console.log("\n2. Same listings on 2026-11-22 — EXPECTED FAIL:");
const failDateResult = DayCardSchema.safeParse({
  ...sampleFilledDay,
  date: "2026-11-22",
  trip_start: "2026-11-22",
  trip_end: "2026-11-22",
});
console.log("success:", failDateResult.success);
if (!failDateResult.success) {
  for (const issue of failDateResult.error.issues) {
    console.log(" -", issue.path.join("."), ":", issue.message);
  }
}

console.log("\n3. Empty day card (2026-11-22) — PASS:");
console.log(JSON.stringify(sampleEmptyDay, null, 2));

console.log("\n4. Unknown listing_id (KYO-S-9999) — EXPECTED FAIL:");
const fakeIdResult = DayCardSchema.safeParse({
  ...sampleFilledDay,
  stay: {
    ...sampleFilledDay.stay,
    listing_id: "KYO-S-9999",
  },
});
console.log("success:", fakeIdResult.success);
if (!fakeIdResult.success) {
  for (const issue of fakeIdResult.error.issues) {
    console.log(" -", issue.path.join("."), ":", issue.message);
  }
}

if (failDateResult.success || fakeIdResult.success) {
  process.exit(1);
}

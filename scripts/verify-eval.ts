import assert from "node:assert/strict";
import {
  createEvalDayCardSchema,
  EMPTY_STAY_MESSAGE,
  filterEligibleListings,
  loadEvalSnapshotIndex,
  toExperienceCard,
  toStayCard,
} from "../lib/eval-schema.ts";
import { parseTripRequest } from "../lib/parse-trip-request.ts";

const index = loadEvalSnapshotIndex();
const stayCount = Array.from(index.values()).filter(
  (r) => r.listing_type === "stay"
).length;
const expCount = Array.from(index.values()).filter(
  (r) => r.listing_type === "experience"
).length;

console.log(
  `Loaded ${index.size} rows from Kyoto Eval Listings CSV (${stayCount} stays, ${expCount} experiences)`
);

// 1. Null rating preserved on KYO-S-0264
const noRatingStay = index.get("KYO-S-0264");
assert.ok(noRatingStay, "KYO-S-0264 should exist in eval snapshot");
assert.equal(noRatingStay.rating, null, "KYO-S-0264 rating must remain null");

// 2. Valid filled day card with exact keys
const stay = index.get("KYO-S-0271")!;
const exp1 = index.get("KYO-E-0171")!;
const schemaGion2 = createEvalDayCardSchema(index, {
  guests: 2,
  exactNeighborhood: "Gion",
});

const stayCard = toStayCard(stay);
const expCard = toExperienceCard(exp1);
assert.deepEqual(Object.keys(stayCard).sort(), [
  "category",
  "listing_id",
  "listing_type",
  "name",
  "price",
  "price_basis",
  "short_description",
]);
assert.deepEqual(Object.keys(expCard).sort(), [
  "category",
  "duration_hours",
  "listing_id",
  "listing_type",
  "max_guests",
  "name",
  "price",
  "price_basis",
  "rating",
  "review_count",
  "short_description",
  "start_time",
]);

const validFilled = schemaGion2.safeParse({
  status: "filled",
  date: "2026-12-15",
  trip_start: "2026-12-15",
  trip_end: "2026-12-17",
  neighborhood: "Gion",
  stay: stayCard,
  experiences: [expCard],
});
assert.equal(validFilled.success, true, "Valid Gion day card must pass");

// 3. Reject gap ID inside KYO-S-0261..0301
const gapIdResult = schemaGion2.safeParse({
  status: "filled",
  date: "2026-12-15",
  trip_start: "2026-12-15",
  trip_end: "2026-12-17",
  neighborhood: "Gion",
  stay: { ...stayCard, listing_id: "KYO-S-0263" },
  experiences: [],
});
assert.equal(gapIdResult.success, false, "Gap ID KYO-S-0263 must be rejected");

// 4. Reject out-of-window date
const badDateResult = schemaGion2.safeParse({
  status: "filled",
  date: "2026-12-14",
  trip_start: "2026-12-14",
  trip_end: "2026-12-17",
  neighborhood: "Gion",
  stay: stayCard,
  experiences: [],
});
assert.equal(badDateResult.success, false, "Out-of-window date must fail");

// 5. Reject REQ-06 (6 guests in Arashiyama -> zero qualifying stays)
const req06Stays = filterEligibleListings(index, {
  tripStart: "2026-12-17",
  tripEnd: "2026-12-19",
  guests: 6,
  neighborhood: "Arashiyama",
}).filter((r) => r.listing_type === "stay");
assert.equal(
  req06Stays.length,
  0,
  "REQ-06 (6 guests in Arashiyama) should have zero qualifying stays"
);

// 6. Empty day card passes with exact message and fails with wrong message
const emptyOk = schemaGion2.safeParse({
  status: "empty",
  date: "2026-12-17",
  trip_start: "2026-12-17",
  trip_end: "2026-12-19",
  neighborhood: "Arashiyama",
  message: EMPTY_STAY_MESSAGE,
  stay: null,
  experiences: [],
});
assert.equal(emptyOk.success, true, "Valid empty card must pass");

const emptyBad = schemaGion2.safeParse({
  status: "empty",
  date: "2026-12-17",
  trip_start: "2026-12-17",
  trip_end: "2026-12-19",
  neighborhood: "Arashiyama",
  message: "No results",
  stay: null,
  experiences: [],
});
assert.equal(emptyBad.success, false, "Non-exact empty message must fail");

// 7. Single-text-box request parsing checks
assert.deepEqual(
  parseTripRequest("Two of us in Kyoto 15-17 Dec, first time here, we want temples and a cheap machiya"),
  { tripStart: "2026-12-15", tripEnd: "2026-12-17", guests: 2, neighborhood: undefined }
);
assert.deepEqual(
  parseTripRequest("Six of us, 17-19 Dec, we want to be in Arashiyama the whole time"),
  { tripStart: "2026-12-17", tripEnd: "2026-12-19", guests: 6, neighborhood: "Arashiyama" }
);
assert.deepEqual(
  parseTripRequest("Just me, one day in Kyoto on 18 Dec"),
  { tripStart: "2026-12-18", tripEnd: "2026-12-18", guests: 1, neighborhood: undefined }
);
assert.deepEqual(
  parseTripRequest("Five of us including grandparents, 18-20 Dec, central near Kawaramachi"),
  { tripStart: "2026-12-18", tripEnd: "2026-12-20", guests: 5, neighborhood: "Downtown Kawaramachi" }
);

console.log("All eval snapshot checks passed!");

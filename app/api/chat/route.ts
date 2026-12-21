import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { generateText, streamText } from "ai";
import { z } from "zod";
import {
  createEvalDayCardSchema,
  EMPTY_STAY_MESSAGE,
  enumerateTripDates,
  filterEligibleListings,
  loadEvalSnapshotIndex,
  SNAPSHOT_MAX_DATE,
  SNAPSHOT_MIN_DATE,
  type EvalDayCard,
} from "../../../lib/eval-schema.ts";
import { parseTripRequest } from "../../../lib/parse-trip-request.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_MODEL = process.env.OPENROUTER_MODEL || "openrouter/free";

const ChatRequestSchema = z.object({
  userMessage: z.string().trim().min(1, "Please enter a trip request."),
  tripStart: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Trip start must be YYYY-MM-DD")
    .optional(),
  tripEnd: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Trip end must be YYYY-MM-DD")
    .optional(),
  guests: z.number().int().min(1).max(20).optional(),
  neighborhood: z.string().optional(),
});

function buildSystemPrompt(params: {
  tripStart: string;
  tripEnd: string;
  tripDates: string[];
  guests: number;
  neighborhood?: string;
  eligibleRowsJson: string;
}): string {
  const neighborhoodRule =
    params.neighborhood && params.neighborhood !== "ALL"
      ? `Exact neighborhood required: "${params.neighborhood}". Every stay and experience must have neighborhood === "${params.neighborhood}".`
      : "No single neighborhood was locked; for each day card, choose one exact neighborhood from the eligible rows and ensure the card's stay belongs to that exact neighborhood.";

  return `You are a Kyoto trip-planning assistant. Use ONLY the provided rows from "Kyoto Eval Listings, 14 December 2026 Snapshot.csv" as your sole source of data. Do not invent, infer, or pull in anything outside these rows.

Trip parameters:
- Trip Start: ${params.tripStart}
- Trip End: ${params.tripEnd}
- Dates in order (${params.tripDates.length} day${params.tripDates.length === 1 ? "" : "s"}): ${params.tripDates.join(", ")}
- Guests: ${params.guests}
- ${neighborhoodRule}
- Snapshot date span: ${SNAPSHOT_MIN_DATE} to ${SNAPSHOT_MAX_DATE}

Strict day card rules:
1. Output EXACTLY ${params.tripDates.length} line(s), one complete valid JSON object per day, in chronological order (${params.tripDates.join(" -> ")}).
2. Output raw newline-delimited JSON (NDJSON) ONLY. No markdown fences, no JSON array brackets, no explanations, no extra text before, between, or after lines.
3. Every listing_id must exist verbatim in the eligible rows below.
4. Copy name, short_description, category, price, and price_basis verbatim from the row ("per_night" for stays, "per_person" for experiences).
5. Filled day card shape:
   {"status":"filled","date":"YYYY-MM-DD","trip_start":"${params.tripStart}","trip_end":"${params.tripEnd}","neighborhood":"<exact neighborhood>","stay":{...},"experiences":[...]}
6. stay object MUST include ONLY these 7 keys (omit duration_hours, start_time, max_guests, review_count, rating):
   listing_type, listing_id, category, name, short_description, price, price_basis
7. Each experience object (0 to 3 experiences per day, non-overlapping times when possible) MUST include ONLY these 12 keys:
   listing_type, listing_id, category, name, short_description, price, price_basis, max_guests, duration_hours, start_time, review_count, rating
8. Never repeat the same experience listing_id across multiple days of the trip. Use each experience at most once across all days; if no unused qualifying experiences remain for a day, output "experiences": [].
9. Keep start_time (HH:MM) and duration_hours exact from the row for experiences. Allow rating to be null when blank in the CSV; never fabricate a rating.
10. If no stay qualifies for a day's neighborhood, guest count, and dates, output this exact empty day card line:
   {"status":"empty","date":"YYYY-MM-DD","trip_start":"${params.tripStart}","trip_end":"${params.tripEnd}","neighborhood":"${params.neighborhood && params.neighborhood !== "ALL" ? params.neighborhood : "Kyoto"}","message":"${EMPTY_STAY_MESSAGE}","stay":null,"experiences":[]}

Eligible snapshot rows (already filtered for trip_start >= available_from, trip_end <= available_to, max_guests >= ${params.guests}${params.neighborhood && params.neighborhood !== "ALL" ? `, neighborhood === "${params.neighborhood}"` : ""}):
${params.eligibleRowsJson}`;
}

export async function POST(request: Request): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsedBody = ChatRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return Response.json(
      {
        error: parsedBody.error.issues
          .map((i) => `${i.path.join(".") || "request"}: ${i.message}`)
          .join("; "),
      },
      { status: 400 }
    );
  }

  const { userMessage } = parsedBody.data;
  const inferred = parseTripRequest(userMessage);
  const tripStart = parsedBody.data.tripStart ?? inferred.tripStart;
  const tripEnd = parsedBody.data.tripEnd ?? inferred.tripEnd;
  const guests = parsedBody.data.guests ?? inferred.guests;
  const rawNeighborhood = parsedBody.data.neighborhood ?? inferred.neighborhood;
  const exactNeighborhood =
    rawNeighborhood && rawNeighborhood !== "ALL" ? rawNeighborhood : undefined;

  if (!tripStart || !tripEnd || tripStart > tripEnd) {
    return Response.json(
      {
        error: `Please include valid trip dates in your message (snapshot spans ${SNAPSHOT_MIN_DATE} to ${SNAPSHOT_MAX_DATE}, for example "Two of us in Gion, 15-17 Dec").`,
      },
      { status: 400 }
    );
  }

  const tripDates = enumerateTripDates(tripStart, tripEnd);
  if (tripDates.length === 0 || tripDates.length > 14) {
    return Response.json(
      { error: "Please select a trip length between 1 and 14 days." },
      { status: 400 }
    );
  }

  const snapshotIndex = loadEvalSnapshotIndex();
  const eligibleRows = filterEligibleListings(snapshotIndex, {
    tripStart,
    tripEnd,
    guests,
    neighborhood: exactNeighborhood,
  });
  const eligibleStays = eligibleRows.filter((r) => r.listing_type === "stay");

  const encoder = new TextEncoder();

  // If no stay qualifies for the selected neighborhood, guest count, and dates,
  // stream valid empty day card(s) with the exact required message.
  if (eligibleStays.length === 0) {
    const emptyNeighborhood = exactNeighborhood ?? "Kyoto";
    const readable = new ReadableStream({
      start(controller) {
        for (const date of tripDates) {
          const emptyCard: EvalDayCard = {
            status: "empty",
            date,
            trip_start: tripStart,
            trip_end: tripEnd,
            neighborhood: emptyNeighborhood,
            message: EMPTY_STAY_MESSAGE,
            stay: null,
            experiences: [],
          };
          controller.enqueue(encoder.encode(`${JSON.stringify(emptyCard)}\n`));
        }
        controller.close();
      },
    });

    return new Response(readable, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return Response.json(
      {
        error:
          "OPENROUTER_API_KEY is not configured. Set it in your environment variables before streaming from OpenRouter.",
      },
      { status: 500 }
    );
  }

  const compactRows = eligibleRows.map((r) => ({
    listing_type: r.listing_type,
    listing_id: r.listing_id,
    neighborhood: r.neighborhood,
    category: r.category,
    name: r.name,
    short_description: r.short_description,
    price: r.price,
    price_basis: r.price_basis,
    max_guests: r.max_guests,
    duration_hours: r.duration_hours,
    start_time: r.start_time,
    available_from: r.available_from,
    available_to: r.available_to,
    review_count: r.review_count,
    rating: r.rating,
  }));

  const DayCardSchema = createEvalDayCardSchema(snapshotIndex, {
    guests,
    exactNeighborhood,
  });

  const systemPrompt = buildSystemPrompt({
    tripStart,
    tripEnd,
    tripDates,
    guests,
    neighborhood: exactNeighborhood,
    eligibleRowsJson: JSON.stringify(compactRows),
  });

  const openrouter = createOpenRouter({ apiKey });

  const readable = new ReadableStream({
    async start(controller) {
      let buffer = "";
      const usedExperienceIds = new Set<string>();
      const validDates = new Set<string>();
      const rejectionErrorsByDate = new Map<string, string>();
      let lastRejectionError = "";

      const emitValidCard = (card: EvalDayCard) => {
        let outputCard = card;
        if (outputCard.status === "filled") {
          const uniqueExperiences = outputCard.experiences.filter((exp) => {
            if (usedExperienceIds.has(exp.listing_id)) {
              return false;
            }
            usedExperienceIds.add(exp.listing_id);
            return true;
          });
          outputCard = {
            ...outputCard,
            experiences: uniqueExperiences,
          };
        }
        validDates.add(outputCard.date);
        controller.enqueue(encoder.encode(`${JSON.stringify(outputCard)}\n`));
      };

      const emitEmptyFallback = (date: string) => {
        const emptyCard: EvalDayCard = {
          status: "empty",
          date,
          trip_start: tripStart,
          trip_end: tripEnd,
          neighborhood: exactNeighborhood ?? "Kyoto",
          message: EMPTY_STAY_MESSAGE,
          stay: null,
          experiences: [],
        };
        validDates.add(date);
        controller.enqueue(encoder.encode(`${JSON.stringify(emptyCard)}\n`));
      };

      const validateAndEmit = (rawLine: string, reportRejected: boolean): boolean => {
        const trimmed = rawLine.trim();
        if (!trimmed || trimmed.startsWith("```")) return false;
        try {
          const parsedJson = JSON.parse(trimmed) as Record<string, unknown>;
          const checked = DayCardSchema.safeParse(parsedJson);
          if (checked.success) {
            emitValidCard(checked.data);
            return true;
          }
          const detail = checked.error.issues
            .map((i) => `${i.path.join(".")}: ${i.message}`)
            .join("; ");
          lastRejectionError = detail;
          if (typeof parsedJson.date === "string") {
            rejectionErrorsByDate.set(parsedJson.date, detail);
          }
          if (reportRejected) {
            controller.enqueue(
              encoder.encode(
                `${JSON.stringify({ status: "rejected", error: detail })}\n`
              )
            );
          }
          return false;
        } catch (err) {
          const detail =
            err instanceof Error ? err.message : "Invalid NDJSON line";
          lastRejectionError = detail;
          if (reportRejected) {
            controller.enqueue(
              encoder.encode(
                `${JSON.stringify({ status: "rejected", error: detail })}\n`
              )
            );
          }
          return false;
        }
      };

      try {
        const { textStream } = streamText({
          model: openrouter(DEFAULT_MODEL),
          system: systemPrompt,
          prompt: userMessage,
        });

        for await (const delta of textStream) {
          buffer += delta;
          let newlineIndex = buffer.indexOf("\n");
          while (newlineIndex !== -1) {
            const line = buffer.slice(0, newlineIndex);
            buffer = buffer.slice(newlineIndex + 1);
            validateAndEmit(line, true);
            newlineIndex = buffer.indexOf("\n");
          }
        }

        if (buffer.trim()) {
          validateAndEmit(buffer, true);
        }

        // Retry each missing date once with the validation error attached.
        // If it still fails, emit an empty day card so the day never vanishes.
        const missingDates = tripDates.filter((d) => !validDates.has(d));
        for (const missingDate of missingDates) {
          const priorError =
            rejectionErrorsByDate.get(missingDate) ||
            lastRejectionError ||
            "No valid card was returned for this date.";
          const alreadyUsed = Array.from(usedExperienceIds);
          const retryPrompt = `${userMessage}

Return ONLY ONE single valid NDJSON day-card object for date "${missingDate}" (no markdown fences, no extra text).
Previous attempt failed validation: ${priorError}${
            alreadyUsed.length > 0
              ? `\nDo NOT reuse these experience listing_ids already assigned to earlier days: ${alreadyUsed.join(", ")}. If no other qualifying experience remains, use "experiences": [].`
              : ""
          }`;

          let recovered = false;
          try {
            const { text } = await generateText({
              model: openrouter(DEFAULT_MODEL),
              system: systemPrompt,
              prompt: retryPrompt,
            });
            const candidateLines = text
              .split("\n")
              .map((l) => l.trim())
              .filter((l) => l && !l.startsWith("```"));
            for (const candidate of candidateLines) {
              if (validateAndEmit(candidate, false)) {
                recovered = true;
                break;
              }
            }
          } catch {
            // Fall through to empty fallback below.
          }

          if (!recovered && !validDates.has(missingDate)) {
            emitEmptyFallback(missingDate);
          }
        }
      } catch (err) {
        // Fill any remaining missing dates with empty cards before closing.
        for (const date of tripDates) {
          if (!validDates.has(date)) {
            emitEmptyFallback(date);
          }
        }
        controller.enqueue(
          encoder.encode(
            `${JSON.stringify({
              status: "error",
              error:
                err instanceof Error
                  ? err.message
                  : "Failed to stream day cards from OpenRouter.",
            })}\n`
          )
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(readable, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

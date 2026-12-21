import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { streamText } from "ai";
import {
  createDayCardSchema,
  EMPTY_STAY_MESSAGE,
  isAvailableForTrip,
  loadSnapshotIndex,
  type DayCard,
} from "./schema.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROMPT_PATH = path.join(__dirname, "PROMPT.md");

export const DEFAULT_FREE_MODEL = process.env.OPENROUTER_MODEL || "openrouter/free";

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

function getOpenRouterProvider() {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Missing OPENROUTER_API_KEY. Set it in your local .env file (never commit .env)."
    );
  }
  return createOpenRouter({ apiKey });
}

function buildSystemPrompt(
  tripStart: string,
  tripEnd: string,
  neighborhoods?: string[]
): { systemPrompt: string; snapshotIndex: ReturnType<typeof loadSnapshotIndex> } {
  const snapshotIndex = loadSnapshotIndex();
  const basePrompt = fs.readFileSync(PROMPT_PATH, "utf-8");

  const allowedNeighborhoods = neighborhoods?.length
    ? new Set(neighborhoods.map((n) => n.toLowerCase()))
    : null;

  const eligibleListings = Array.from(snapshotIndex.values()).filter((row) => {
    if (row.listing_type === "stay" && MISNAMED_STAY_IDS.has(row.listing_id)) {
      return false;
    }
    if (!isAvailableForTrip(tripStart, tripEnd, row.available_from, row.available_to)) {
      return false;
    }
    if (allowedNeighborhoods && !allowedNeighborhoods.has(row.neighborhood.toLowerCase())) {
      return false;
    }
    return true;
  });

  const compactCsvRows = eligibleListings.map((r) => ({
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

  const systemPrompt = `${basePrompt}

Eligible snapshot rows for ${tripStart} to ${tripEnd}:
${JSON.stringify(compactCsvRows)}

If no stay is eligible for a requested date and neighborhood, output an empty card JSON line with:
{"status":"empty","date":"YYYY-MM-DD","trip_start":"${tripStart}","trip_end":"${tripEnd}","neighborhood":"<neighborhood>","message":"${EMPTY_STAY_MESSAGE}","stay":null,"experiences":[]}
`;

  return { systemPrompt, snapshotIndex };
}

export interface StreamDayCardsOptions {
  userMessage: string;
  tripStart: string;
  tripEnd: string;
  neighborhoods?: string[];
  model?: string;
}

/**
 * Calls OpenRouter's free model via Vercel AI SDK (`streamText` + `@openrouter/ai-sdk-provider`)
 * and yields validated NDJSON day cards one complete card at a time as each line arrives.
 */
export async function* streamDayCards(
  options: StreamDayCardsOptions
): AsyncGenerator<{ rawLine: string; card: DayCard | null; error?: string }> {
  const { systemPrompt, snapshotIndex } = buildSystemPrompt(
    options.tripStart,
    options.tripEnd,
    options.neighborhoods
  );
  const DayCardSchema = createDayCardSchema(snapshotIndex);
  const openrouter = getOpenRouterProvider();

  const { textStream } = streamText({
    model: openrouter(options.model ?? DEFAULT_FREE_MODEL),
    system: systemPrompt,
    prompt: options.userMessage,
  });

  let buffer = "";

  const processLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return null;
    try {
      const parsedJson = JSON.parse(trimmed);
      const checked = DayCardSchema.safeParse(parsedJson);
      if (!checked.success) {
        return {
          rawLine: trimmed,
          card: null,
          error: checked.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
        };
      }
      return { rawLine: trimmed, card: checked.data };
    } catch (err) {
      return {
        rawLine: trimmed,
        card: null,
        error: err instanceof Error ? err.message : "Invalid JSON line",
      };
    }
  };

  for await (const delta of textStream) {
    buffer += delta;

    let newlineIndex = buffer.indexOf("\n");
    while (newlineIndex !== -1) {
      const line = buffer.slice(0, newlineIndex);
      buffer = buffer.slice(newlineIndex + 1);
      const result = processLine(line);
      if (result) yield result;
      newlineIndex = buffer.indexOf("\n");
    }
  }

  if (buffer.trim()) {
    const result = processLine(buffer);
    if (result) yield result;
  }
}

/**
 * Standard Fetch API POST handler compatible with Next.js App Router / Edge / Node servers.
 * Streams validated NDJSON day cards to the client one line at a time.
 */
export async function POST(request: Request): Promise<Response> {
  const body = (await request.json()) as StreamDayCardsOptions;
  const encoder = new TextEncoder();

  const readable = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of streamDayCards(body)) {
          if (event.card) {
            controller.enqueue(encoder.encode(`${JSON.stringify(event.card)}\n`));
          } else {
            controller.enqueue(
              encoder.encode(`${JSON.stringify({ status: "rejected", error: event.error })}\n`)
            );
          }
        }
      } catch (err) {
        controller.enqueue(
          encoder.encode(
            `${JSON.stringify({
              status: "error",
              error: err instanceof Error ? err.message : "Stream error",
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
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}

// Direct CLI run via `npm run chat`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const options: StreamDayCardsOptions = {
    userMessage:
      "Stream Mei's three day cards for Kyoto from 2026-11-28 to 2026-11-30 across Gion, Higashiyama, and Arashiyama. One stay and two non-overlapping experiences per day, using only the provided snapshot rows.",
    tripStart: "2026-11-28",
    tripEnd: "2026-11-30",
    neighborhoods: ["Gion", "Higashiyama", "Arashiyama"],
  };

  console.log(`Calling OpenRouter free model (${DEFAULT_FREE_MODEL})...`);
  let count = 0;
  for await (const event of streamDayCards(options)) {
    if (event.card) {
      count++;
      console.log(`[card ${count} VALID] ${JSON.stringify(event.card)}`);
    } else {
      console.log(`[line REJECTED] ${event.error} | raw=${event.rawLine}`);
    }
  }
}

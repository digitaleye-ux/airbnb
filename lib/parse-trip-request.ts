export interface ParsedTripRequest {
  tripStart: string | null;
  tripEnd: string | null;
  guests: number;
  neighborhood: string | undefined;
}

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  a: 1,
  single: 1,
  solo: 1,
  two: 2,
  couple: 2,
  pair: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

const KNOWN_NEIGHBORHOODS: Array<{ canonical: string; aliases: string[] }> = [
  {
    canonical: "Downtown Kawaramachi",
    aliases: ["downtown kawaramachi", "kawaramachi"],
  },
  { canonical: "Kyoto Station", aliases: ["kyoto station"] },
  { canonical: "Higashiyama", aliases: ["higashiyama"] },
  { canonical: "Arashiyama", aliases: ["arashiyama"] },
  { canonical: "Fushimi", aliases: ["fushimi"] },
  { canonical: "Kitayama", aliases: ["kitayama"] },
  { canonical: "Nishijin", aliases: ["nishijin"] },
  { canonical: "Okazaki", aliases: ["okazaki"] },
  { canonical: "Sagano", aliases: ["sagano"] },
  { canonical: "Gion", aliases: ["gion"] },
];

const MONTHS: Record<string, string> = {
  jan: "01",
  january: "01",
  feb: "02",
  february: "02",
  mar: "03",
  march: "03",
  apr: "04",
  april: "04",
  may: "05",
  jun: "06",
  june: "06",
  jul: "07",
  july: "07",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  dec: "12",
  december: "12",
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toIsoDate(year: number, month: string, day: number): string | null {
  if (day < 1 || day > 31) return null;
  const iso = `${year}-${month}-${pad2(day)}`;
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) {
    return null;
  }
  return iso;
}

function parseDates(text: string): {
  tripStart: string | null;
  tripEnd: string | null;
} {
  // 1. Explicit ISO dates: YYYY-MM-DD (one or two)
  const isoMatches = Array.from(text.matchAll(/\b(20\d{2}-\d{2}-\d{2})\b/g)).map(
    (m) => m[1]
  );
  if (isoMatches.length >= 2) {
    const [a, b] = isoMatches;
    return a <= b
      ? { tripStart: a, tripEnd: b }
      : { tripStart: b, tripEnd: a };
  }
  if (isoMatches.length === 1) {
    return { tripStart: isoMatches[0], tripEnd: isoMatches[0] };
  }

  const lower = text.toLowerCase();

  // 2. "15-17 Dec" / "16–19 December" / "16th to the 18th Dec"
  const dayRangeMonth = lower.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s*(?:-|–|—|to(?:\s+the)?)\s*(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(20\d{2}))?\b/
  );
  if (dayRangeMonth) {
    const startDay = Number(dayRangeMonth[1]);
    const endDay = Number(dayRangeMonth[2]);
    const month = MONTHS[dayRangeMonth[3]];
    const year = dayRangeMonth[4] ? Number(dayRangeMonth[4]) : 2026;
    const tripStart = toIsoDate(year, month, startDay);
    const tripEnd = toIsoDate(year, month, endDay);
    if (tripStart && tripEnd && tripStart <= tripEnd) {
      return { tripStart, tripEnd };
    }
  }

  // 3. "Dec 15-17" / "December 21 to 23"
  const monthDayRange = lower.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?\s*(?:-|–|—|to(?:\s+the)?)\s*(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d{2}))?\b/
  );
  if (monthDayRange) {
    const month = MONTHS[monthDayRange[1]];
    const startDay = Number(monthDayRange[2]);
    const endDay = Number(monthDayRange[3]);
    const year = monthDayRange[4] ? Number(monthDayRange[4]) : 2026;
    const tripStart = toIsoDate(year, month, startDay);
    const tripEnd = toIsoDate(year, month, endDay);
    if (tripStart && tripEnd && tripStart <= tripEnd) {
      return { tripStart, tripEnd };
    }
  }

  // 4. "weekend of the 19th" -> 19th to 20th Dec 2026
  const weekendMatch = lower.match(
    /\bweekend\s+of\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b/
  );
  if (weekendMatch) {
    const startDay = Number(weekendMatch[1]);
    const tripStart = toIsoDate(2026, "12", startDay);
    const tripEnd = toIsoDate(2026, "12", startDay + 1);
    if (tripStart && tripEnd) {
      return { tripStart, tripEnd };
    }
  }

  // 5. Single day with month: "18 Dec" / "December 18"
  const singleDayMonth = lower.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(20\d{2}))?\b/
  );
  if (singleDayMonth) {
    const day = Number(singleDayMonth[1]);
    const month = MONTHS[singleDayMonth[2]];
    const year = singleDayMonth[3] ? Number(singleDayMonth[3]) : 2026;
    const iso = toIsoDate(year, month, day);
    if (iso) return { tripStart: iso, tripEnd: iso };
  }

  const singleMonthDay = lower.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d{2}))?\b/
  );
  if (singleMonthDay) {
    const month = MONTHS[singleMonthDay[1]];
    const day = Number(singleMonthDay[2]);
    const year = singleMonthDay[3] ? Number(singleMonthDay[3]) : 2026;
    const iso = toIsoDate(year, month, day);
    if (iso) return { tripStart: iso, tripEnd: iso };
  }

  // 6. Ordinal range without month (e.g., "16th to the 18th") -> Dec 2026
  const ordinalRange = lower.match(
    /\b(\d{1,2})(?:st|nd|rd|th)\s*(?:-|–|—|to(?:\s+the)?)\s*(\d{1,2})(?:st|nd|rd|th)\b/
  );
  if (ordinalRange) {
    const tripStart = toIsoDate(2026, "12", Number(ordinalRange[1]));
    const tripEnd = toIsoDate(2026, "12", Number(ordinalRange[2]));
    if (tripStart && tripEnd && tripStart <= tripEnd) {
      return { tripStart, tripEnd };
    }
  }

  return { tripStart: null, tripEnd: null };
}

function parseGuests(text: string): number {
  const lower = text.toLowerCase();

  if (/\b(just me|solo|by myself|myself|on my own)\b/.test(lower)) {
    return 1;
  }
  if (/\b(a couple|couple|anniversary)\b/.test(lower)) {
    return 2;
  }

  const numericMatch = lower.match(
    /\b(\d{1,2})\s+(?:guests?|people|persons?|travelers?|travellers?|friends?|coworkers?|adults?)\b/
  );
  if (numericMatch) {
    return Math.max(1, Number(numericMatch[1]));
  }

  const phraseMatch = lower.match(
    /\b(?:family|party|group)\s+of\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\b/
  );
  if (phraseMatch) {
    const token = phraseMatch[1];
    return WORD_NUMBERS[token] ?? Math.max(1, Number(token));
  }

  const ofUsMatch = lower.match(
    /\b(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\s+(?:of us|people|guests?|friends?|coworkers?)\b/
  );
  if (ofUsMatch) {
    const token = ofUsMatch[1];
    return WORD_NUMBERS[token] ?? Math.max(1, Number(token));
  }

  return 2;
}

function parseNeighborhood(text: string): string | undefined {
  const lower = text.toLowerCase();
  for (const entry of KNOWN_NEIGHBORHOODS) {
    for (const alias of entry.aliases) {
      if (lower.includes(alias)) {
        return entry.canonical;
      }
    }
  }
  return undefined;
}

/**
 * Browser-safe parser that extracts Trip Start, Trip End, Guests, and exact
 * snapshot neighborhood from a single natural-language chat message.
 */
export function parseTripRequest(userMessage: string): ParsedTripRequest {
  const { tripStart, tripEnd } = parseDates(userMessage);
  const guests = parseGuests(userMessage);
  const neighborhood = parseNeighborhood(userMessage);
  return { tripStart, tripEnd, guests, neighborhood };
}

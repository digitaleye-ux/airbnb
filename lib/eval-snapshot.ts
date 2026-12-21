import fs from "node:fs";
import path from "node:path";

export const EVAL_SNAPSHOT_FILENAME =
  "Kyoto Eval Listings, 14 December 2026 Snapshot.csv";

export const EVAL_SNAPSHOT_CSV_PATH = path.join(
  process.cwd(),
  EVAL_SNAPSHOT_FILENAME
);

export type RawSnapshotRow = Record<string, string>;

/**
 * Parses an RFC-4180 CSV string into an array of row objects keyed by header name.
 * Handles quoted fields containing commas and escaped double quotes.
 */
function parseCsv(content: string): RawSnapshotRow[] {
  const rows: string[][] = [];
  let currentField = "";
  let currentRow: string[] = [];
  let inQuotes = false;

  const text = content
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentField);
      currentField = "";
    } else if (ch === "\n") {
      currentRow.push(currentField);
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.some((cell) => cell.length > 0)) {
      rows.push(currentRow);
    }
  }

  if (rows.length === 0) {
    return [];
  }

  const headers = rows[0];
  return rows.slice(1).map((values) => {
    const row: RawSnapshotRow = {};
    for (let i = 0; i < headers.length; i++) {
      row[headers[i]] = values[i] ?? "";
    }
    return row;
  });
}

export function readEvalSnapshotCsv(
  csvPath: string = EVAL_SNAPSHOT_CSV_PATH
): RawSnapshotRow[] {
  const content = fs.readFileSync(/*turbopackIgnore: true*/ csvPath, "utf-8");
  return parseCsv(content);
}

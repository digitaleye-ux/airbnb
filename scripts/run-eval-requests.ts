import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

interface EvalRequestRow {
  requestId: string;
  requestText: string;
  tripStart: string;
  tripEnd: string;
  tripDays: number;
  guests: number;
}

interface EvalResult {
  requestId: string;
  requestText: string;
  expectedDays: number;
  httpStatus: number;
  durationMs: number;
  filled: number;
  empty: number;
  rejected: number;
  errors: string[];
  stayIds: string[];
  experienceIds: string[];
  duplicateExperienceIds: string[];
}

const XLSX_PATH = path.join(
  process.cwd(),
  "Kyoto Trip Requests REQ-01 to REQ-20.xlsx"
);

function loadRequestsFromXlsx(xlsxPath: string): EvalRequestRow[] {
  const py = `
import json, sys, zipfile, xml.etree.ElementTree as ET
with zipfile.ZipFile(sys.argv[1]) as z:
    ns = {"a": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    sst = []
    if "xl/sharedStrings.xml" in z.namelist():
        root = ET.fromstring(z.read("xl/sharedStrings.xml"))
        for si in root.findall("a:si", ns):
            sst.append("".join(t.text or "" for t in si.findall(".//a:t", ns)))
    sheet = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
    out = []
    for row in sheet.findall(".//a:sheetData/a:row", ns)[1:]:
        vals = []
        for c in row.findall("a:c", ns):
            t = c.attrib.get("t")
            v = c.find("a:v", ns)
            if v is None:
                inline = c.find("a:is/a:t", ns)
                vals.append(inline.text if inline is not None else "")
            elif t == "s":
                vals.append(sst[int(v.text)])
            else:
                vals.append(v.text)
        if len(vals) >= 6 and vals[0]:
            out.append({
                "requestId": vals[0],
                "requestText": vals[1],
                "tripStart": vals[2],
                "tripEnd": vals[3],
                "tripDays": int(float(vals[4])),
                "guests": int(float(vals[5])),
            })
    print(json.dumps(out))
`;
  const raw = execFileSync("python3", ["-c", py, xlsxPath], {
    encoding: "utf-8",
  });
  return JSON.parse(raw) as EvalRequestRow[];
}

function escapeCell(value: string): string {
  return value.replaceAll("|", "\\|").replaceAll("\n", " ");
}

async function runRequest(
  endpoint: string,
  row: EvalRequestRow
): Promise<EvalResult> {
  const started = Date.now();
  let httpStatus = 0;
  let filled = 0;
  let empty = 0;
  let rejected = 0;
  const errors: string[] = [];
  const stayIds: string[] = [];
  const experienceIds: string[] = [];
  const seenExperiences = new Set<string>();
  const duplicateExperienceIds = new Set<string>();

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userMessage: row.requestText }),
      signal: AbortSignal.timeout(120_000),
    });
    httpStatus = response.status;

    if (!response.ok) {
      const body = await response.text();
      errors.push(body.slice(0, 200) || `HTTP ${response.status}`);
      return {
        requestId: row.requestId,
        requestText: row.requestText,
        expectedDays: row.tripDays,
        httpStatus,
        durationMs: Date.now() - started,
        filled,
        empty,
        rejected,
        errors,
        stayIds,
        experienceIds,
        duplicateExperienceIds: [],
      };
    }

    const text = await response.text();
    const lines = text
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    for (const line of lines) {
      let obj: Record<string, unknown>;
      try {
        obj = JSON.parse(line) as Record<string, unknown>;
      } catch {
        rejected++;
        errors.push(`Malformed JSON line: ${line.slice(0, 120)}`);
        continue;
      }

      if (obj.status === "filled") {
        filled++;
        const stay = obj.stay as { listing_id?: string } | undefined;
        if (stay?.listing_id) stayIds.push(stay.listing_id);
        const exps = Array.isArray(obj.experiences) ? obj.experiences : [];
        for (const exp of exps) {
          const id = (exp as { listing_id?: string }).listing_id;
          if (!id) continue;
          if (seenExperiences.has(id)) {
            duplicateExperienceIds.add(id);
          } else {
            seenExperiences.add(id);
          }
          experienceIds.push(id);
        }
      } else if (obj.status === "empty") {
        empty++;
      } else if (obj.status === "rejected") {
        rejected++;
        if (typeof obj.error === "string") errors.push(obj.error);
      } else if (obj.status === "error") {
        if (typeof obj.error === "string") errors.push(obj.error);
        else errors.push("Stream error");
      } else {
        rejected++;
        errors.push(`Unknown status: ${String(obj.status)}`);
      }
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : "Network error");
  }

  return {
    requestId: row.requestId,
    requestText: row.requestText,
    expectedDays: row.tripDays,
    httpStatus,
    durationMs: Date.now() - started,
    filled,
    empty,
    rejected,
    errors,
    stayIds,
    experienceIds,
    duplicateExperienceIds: Array.from(duplicateExperienceIds),
  };
}

function buildMarkdown(baseUrl: string, results: EvalResult[]): string {
  const totals = results.reduce(
    (acc, r) => {
      acc.filled += r.filled;
      acc.empty += r.empty;
      acc.rejected += r.rejected;
      acc.errors += r.errors.length > 0 ? 1 : 0;
      return acc;
    },
    { filled: 0, empty: 0, rejected: 0, errors: 0 }
  );

  const lines: string[] = [
    "# Kyoto Trip Chat — Live Eval Results (REQ-01 to REQ-20)",
    "",
    `- **Endpoint:** \`${baseUrl}/api/chat\``,
    `- **Run at:** ${new Date().toISOString()}`,
    `- **Totals across ${results.length} requests:** ${totals.filled} filled, ${totals.empty} empty, ${totals.rejected} rejected, ${totals.errors} requests with errors`,
    "",
    "| Request | Expected Days | HTTP | Filled | Empty | Rejected | Time (ms) | Stays | Experiences | Notes / Errors |",
    "|---|---:|---:|---:|---:|---:|---:|---|---|---|",
  ];

  for (const r of results) {
    const uniqueStays = Array.from(new Set(r.stayIds)).join(", ") || "—";
    const uniqueExps = Array.from(new Set(r.experienceIds)).join(", ") || "—";
    const notes: string[] = [];
    if (r.duplicateExperienceIds.length > 0) {
      notes.push(`dup exp: ${r.duplicateExperienceIds.join(", ")}`);
    }
    if (r.errors.length > 0) {
      notes.push(escapeCell(r.errors.join("; ").slice(0, 140)));
    }
    lines.push(
      `| ${r.requestId} | ${r.expectedDays} | ${r.httpStatus} | ${r.filled} | ${r.empty} | ${r.rejected} | ${r.durationMs} | ${uniqueStays} | ${uniqueExps} | ${notes.join("; ") || "—"} |`
    );
  }

  lines.push("");
  return lines.join("\n");
}

async function main() {
  const rawBaseUrl = process.argv[2] ?? process.env.EVAL_BASE_URL ?? "";
  const baseUrl = rawBaseUrl.trim().replace(/\/+$/, "");
  if (!baseUrl) {
    console.error(
      "Usage: npm run eval:live -- https://<your-vercel-app>.vercel.app"
    );
    process.exit(1);
  }

  const endpoint = `${baseUrl}/api/chat`;
  const rows = loadRequestsFromXlsx(XLSX_PATH);
  const concurrency = Math.max(
    1,
    Number(process.env.EVAL_CONCURRENCY || "5") || 5
  );
  console.log(
    `Running ${rows.length} requests against ${endpoint} (concurrency=${concurrency})...\n`
  );

  const results: EvalResult[] = new Array(rows.length);
  let nextIndex = 0;

  async function worker() {
    while (true) {
      const idx = nextIndex++;
      if (idx >= rows.length) break;
      const row = rows[idx];
      const result = await runRequest(endpoint, row);
      results[idx] = result;
      console.log(
        `${row.requestId}: HTTP ${result.httpStatus} | filled=${result.filled} empty=${result.empty} rejected=${result.rejected} (${result.durationMs}ms)${
          result.errors.length ? ` | err=${result.errors[0].slice(0, 80)}` : ""
        }`
      );
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, rows.length) }, () => worker())
  );

  const jsonPath = path.join(process.cwd(), "eval-results.json");
  const mdPath = path.join(process.cwd(), "eval-results.md");

  fs.writeFileSync(
    jsonPath,
    JSON.stringify(
      { endpoint, runAt: new Date().toISOString(), results },
      null,
      2
    ) + "\n",
    "utf-8"
  );
  fs.writeFileSync(mdPath, buildMarkdown(baseUrl, results), "utf-8");

  console.log(`\nSaved ${path.basename(jsonPath)} and ${path.basename(mdPath)}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

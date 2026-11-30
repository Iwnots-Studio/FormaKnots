function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      out.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  out.push(current);
  return out;
}

function escapeCsvCell(val: unknown): string {
  const str = val === null || val === undefined ? "" : String(val);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function csvToJsonRecords(csvText: string): Array<Record<string, string>> {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  const headers = splitCsvLine(lines[0]).map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cols = splitCsvLine(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h || `col_${i}`] = (cols[i] ?? "").trim();
    });
    return obj;
  });
}

export function jsonToCsvText(jsonText: string): string {
  const parsed = JSON.parse(jsonText) as unknown;
  const rows: Array<Record<string, unknown>> = Array.isArray(parsed)
    ? (parsed as Array<Record<string, unknown>>)
    : parsed && typeof parsed === "object"
      ? [parsed as Record<string, unknown>]
      : [];
  if (rows.length === 0) throw new Error("JSON must be an object or array of objects.");

  const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const headerLine = headers.map(escapeCsvCell).join(",");
  const bodyLines = rows.map((r) => headers.map((h) => escapeCsvCell(r[h])).join(","));
  return [headerLine, ...bodyLines].join("\n");
}

export function recordsToMarkdownTable(rows: Array<Record<string, unknown>>): string {
  if (rows.length === 0) return "";
  const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const head = `| ${headers.join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map(
    (r) => `| ${headers.map((h) => String(r[h] ?? "").replace(/\|/g, "\\|")).join(" | ")} |`
  );
  return [head, sep, ...body].join("\n");
}

export async function convertTabularInBrowser(
  file: File,
  targetFormat: "json" | "csv" | "md"
): Promise<{ blob: Blob; filename: string }> {
  const raw = await file.text();
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  const stem = file.name.replace(/\.[^.]+$/, "");

  let records: Array<Record<string, unknown>> = [];
  if (ext === "csv") {
    records = csvToJsonRecords(raw);
  } else if (ext === "json") {
    const parsed = JSON.parse(raw) as unknown;
    records = Array.isArray(parsed)
      ? (parsed as Array<Record<string, unknown>>)
      : [parsed as Record<string, unknown>];
  } else {
    throw new Error("Browser tabular engine supports CSV and JSON inputs.");
  }

  if (targetFormat === "json") {
    const txt = JSON.stringify(records, null, 2);
    return { blob: new Blob([txt], { type: "application/json" }), filename: `${stem}.json` };
  }
  if (targetFormat === "csv") {
    const txt = jsonToCsvText(JSON.stringify(records));
    return { blob: new Blob([txt], { type: "text/csv" }), filename: `${stem}.csv` };
  }
  const md = recordsToMarkdownTable(records);
  return { blob: new Blob([md], { type: "text/markdown" }), filename: `${stem}.md` };
}

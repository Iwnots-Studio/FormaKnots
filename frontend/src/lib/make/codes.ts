/** Barcodes (Code 128, EAN-13), CSV parsing and calendar grids for the Make tools. */

/* ------------------------------------------------------------------ Code 128 */
// Bar/space widths for symbol values 0..106 (106 = stop, 7 elements incl. final bar).
const C128 = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];

/**
 * Code 128 symbol values for `text`: code set C for long digit runs, B otherwise.
 * Returns the values including start, check and stop.
 */
export function code128Values(text: string): number[] {
  if (!text) throw new Error("Barcode text is empty.");
  for (const ch of text) {
    const c = ch.charCodeAt(0);
    if (c < 32 || c > 126) throw new Error(`Code 128 cannot encode "${ch}".`);
  }
  const out: number[] = [];
  let set: "B" | "C" | null = null;
  let i = 0;
  const digitRun = (at: number) => {
    let n = 0;
    while (at + n < text.length && /\d/.test(text[at + n])) n++;
    return n;
  };
  while (i < text.length) {
    const run = digitRun(i);
    // Runs of 4+ digits pack two per symbol in set C; an odd leftover digit goes through set B.
    if (run >= 4) {
      if (set !== "C") {
        out.push(set === null ? 105 : 99);
        set = "C";
      }
      const pairs = Math.floor(run / 2);
      for (let k = 0; k < pairs; k++) {
        out.push(Number(text.slice(i, i + 2)));
        i += 2;
      }
      continue;
    }
    if (set !== "B") {
      out.push(set === null ? 104 : 100);
      set = "B";
    }
    out.push(text.charCodeAt(i) - 32);
    i++;
  }
  const check = out.reduce((sum, v, k) => sum + v * (k === 0 ? 1 : k), 0) % 103;
  out.push(check, 106);
  return out;
}

/** Alternating bar/space widths in modules (starts with a bar), with 10-module quiet zones excluded. */
export function code128Widths(text: string): number[] {
  return code128Values(text).flatMap((v) => C128[v].split("").map(Number));
}

/* ------------------------------------------------------------------ EAN-13 */
const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
const R = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"];
const PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

export function ean13CheckDigit(first12: string): number {
  const sum = first12.split("").reduce((s, d, i) => s + Number(d) * (i % 2 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10;
}

/** EAN-13 as 95 modules ('1' bar, '0' space). Accepts 12 digits (check added) or 13 (check verified). */
export function ean13Modules(input: string): { modules: string; digits: string } {
  const d = input.replace(/\s/g, "");
  if (!/^\d{12,13}$/.test(d)) throw new Error("EAN-13 needs 12 or 13 digits.");
  const check = ean13CheckDigit(d.slice(0, 12));
  if (d.length === 13 && Number(d[12]) !== check) throw new Error(`EAN-13 check digit should be ${check}.`);
  const digits = d.slice(0, 12) + check;
  const parity = PARITY[Number(digits[0])];
  let m = "101";
  for (let i = 1; i <= 6; i++) m += (parity[i - 1] === "L" ? L : G)[Number(digits[i])];
  m += "01010";
  for (let i = 7; i <= 12; i++) m += R[Number(digits[i])];
  m += "101";
  return { modules: m, digits };
}

/* ------------------------------------------------------------------ CSV */
/** RFC 4180-ish CSV with quotes; detects ',' ';' or tab from the header line. */
export function parseCsv(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const delim = [",", ";", "\t"].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const records: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      records.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    records.push(row);
  }
  const nonEmpty = records.filter((r) => r.some((c) => c.trim()));
  const headers = (nonEmpty.shift() ?? []).map((h) => h.trim());
  return { headers, rows: nonEmpty.map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? "").trim()]))) };
}

/** Replace {Column} placeholders with row values (case-insensitive column match). */
export function fillRow(template: string, row: Record<string, string>): string {
  const lower = Object.fromEntries(Object.entries(row).map(([k, v]) => [k.toLowerCase(), v]));
  return template.replace(/\{([^{}]+)\}/g, (m, k: string) => lower[k.trim().toLowerCase()] ?? m);
}

/* ------------------------------------------------------------------ calendar */
/** Weeks of a month as day numbers (null for blanks); weekStart 1 = Monday, 0 = Sunday. */
export function monthGrid(year: number, month: number, weekStart: 0 | 1): (number | null)[][] {
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const lead = (first - weekStart + 7) % 7;
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const weeks: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export function weekdayNames(locale: "en" | "id", weekStart: 0 | 1, style: "short" | "narrow" = "short"): string[] {
  const fmt = new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-GB", { weekday: style });
  // 2023-01-01 was a Sunday.
  return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2023, 0, 1 + ((i + weekStart) % 7))));
}

export function monthName(locale: "en" | "id", month: number): string {
  return new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-GB", { month: "long" }).format(new Date(2023, month, 1));
}

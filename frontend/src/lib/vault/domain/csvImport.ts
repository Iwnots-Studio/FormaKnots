import { parseTotpInput, type TotpConfig } from "../crypto/totp";
import type { ItemDraft } from "./types";

/**
 * Import password exports from Chrome/Edge, Firefox and Bitwarden (CSV).
 * Pure; runs inside the worker so the plaintext CSV never touches the main thread after reading.
 */

export type CsvFormat = "chrome" | "firefox" | "bitwarden";

export interface CsvImportResult {
  format: CsvFormat;
  drafts: ItemDraft[];
  skipped: Array<{ line: number; reason: string }>;
  /** Rows imported with a field dropped (e.g. unreadable TOTP). */
  warnings: Array<{ line: number; reason: string }>;
}

/** RFC 4180: quoted fields, doubled quotes, CR/LF and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && field === "") quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ""));
}

function detectFormat(header: string[]): CsvFormat | null {
  const h = header.map((x) => x.trim().toLowerCase());
  if (h.includes("login_password") && h.includes("type")) return "bitwarden";
  if (h.includes("httprealm") || h.includes("formactionorigin")) return "firefox";
  if (h.includes("password") && h.includes("username") && h.includes("url")) return "chrome";
  return null;
}

function hostTitle(url: string): string {
  try {
    return new URL(/^[a-z]+:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function importPasswordCsv(text: string): CsvImportResult {
  const rows = parseCsv(text);
  if (rows.length === 0) throw new Error("The CSV file is empty.");
  const format = detectFormat(rows[0]);
  if (!format) {
    throw new Error("Unrecognised CSV. Export from Chrome/Edge, Firefox or Bitwarden (.csv, unencrypted).");
  }
  const idx = new Map(rows[0].map((name, i) => [name.trim().toLowerCase(), i]));
  const get = (r: string[], key: string) => (idx.has(key) ? (r[idx.get(key)!] ?? "") : "");
  const drafts: ItemDraft[] = [];
  const skipped: CsvImportResult["skipped"] = [];
  const warnings: CsvImportResult["warnings"] = [];

  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    if (r.length < idx.size) {
      skipped.push({ line, reason: "missing columns" });
      return;
    }
    if (format === "bitwarden") {
      const type = get(r, "type").trim().toLowerCase();
      const title = get(r, "name").trim();
      const tags = get(r, "folder").trim() ? [get(r, "folder").trim()] : [];
      const favorite = get(r, "favorite").trim() === "1";
      const notes = get(r, "notes") || undefined;
      if (type === "note") {
        drafts.push({ kind: "note", title: title || "Imported note", body: notes ?? "", tags, favorite });
        return;
      }
      if (type !== "login") {
        skipped.push({ line, reason: `unsupported type "${type || "empty"}"` });
        return;
      }
      const urls = get(r, "login_uri").split(",").map((u) => u.trim()).filter(Boolean);
      const totpRaw = get(r, "login_totp").trim();
      let totp: TotpConfig | undefined;
      if (totpRaw) {
        try {
          totp = parseTotpInput(totpRaw).config;
        } catch {
          warnings.push({ line, reason: "TOTP secret unreadable, imported without it" });
        }
      }
      drafts.push({
        kind: "login",
        title: title || hostTitle(urls[0] ?? "") || "Imported login",
        username: get(r, "login_username"),
        password: get(r, "login_password"),
        urls,
        totp,
        notes,
        tags,
        favorite,
      });
      return;
    }
    const url = get(r, "url").trim();
    const password = get(r, "password");
    if (!url && !password) {
      skipped.push({ line, reason: "no URL and no password" });
      return;
    }
    drafts.push({
      kind: "login",
      title: (format === "chrome" ? get(r, "name").trim() : "") || hostTitle(url) || "Imported login",
      username: get(r, "username"),
      password,
      urls: url ? [url] : [],
      notes: (format === "chrome" ? get(r, "note") : "") || undefined,
      tags: [],
      favorite: false,
    });
  });
  return { format, drafts, skipped, warnings };
}

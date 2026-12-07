import { describe, expect, it } from "vitest";
import { detectProvider, sanitizeEnvVarName } from "@/lib/vault/domain/providerDetect";
import { generatePassword, generatorEntropyBits, secureRandomInt, DEFAULT_GENERATOR } from "@/lib/vault/domain/generator";
import { auditItems, isWeakPassword } from "@/lib/vault/domain/audit";
import { importPasswordCsv, parseCsv } from "@/lib/vault/domain/csvImport";
import { normalizeDraft, toSummary, VaultValidationError } from "@/lib/vault/domain/validate";
import type { VaultItem } from "@/lib/vault/domain/types";

describe("provider detection", () => {
  it.each([
    ["sk-proj-abcdefghijklmnopqrstuvwxyz0123", "OpenAI"],
    ["sk-ant-api03-xxxxxxxx", "Anthropic"],
    ["ghp_" + "a".repeat(36), "GitHub"],
    ["github_pat_11ABC", "GitHub"],
    ["AKIAIOSFODNN7EXAMPLE", "AWS"],
    ["sk_live_123", "Stripe"],
    ["xoxb-123-456", "Slack"],
  ])("%s → %s", (key, provider) => {
    expect(detectProvider(key)?.provider).toBe(provider);
  });
  it("sets environment for Stripe and returns null for unknown keys", () => {
    expect(detectProvider("sk_test_abc")?.environment).toBe("dev");
    expect(detectProvider("random-token-123")).toBeNull();
  });
  it("sanitises env var names", () => {
    expect(sanitizeEnvVarName("openai key (prod)")).toBe("OPENAI_KEY_PROD");
    expect(sanitizeEnvVarName("1password")).toBe("_1PASSWORD");
  });
});

describe("generator", () => {
  it("honours length and includes every chosen class", () => {
    for (let i = 0; i < 50; i += 1) {
      const pw = generatePassword({ ...DEFAULT_GENERATOR, length: 16 });
      expect(pw).toHaveLength(16);
      expect(pw).toMatch(/[a-z]/);
      expect(pw).toMatch(/[A-Z]/);
      expect(pw).toMatch(/[0-9]/);
      expect(pw).toMatch(/[^A-Za-z0-9]/);
      expect(pw).not.toMatch(/[0O1lI|]/);
    }
  });
  it("rejection sampling discards the biased tail", () => {
    const seq = [2 ** 32 - 1, 7];
    const fake = (b: Uint32Array) => {
      b[0] = seq.shift()!;
    };
    expect(secureRandomInt(10, fake)).toBe(7);
  });
  it("is roughly uniform (chi-square, 10 buckets, 20k draws)", () => {
    const counts = new Array(10).fill(0);
    for (let i = 0; i < 20_000; i += 1) counts[secureRandomInt(10)] += 1;
    const chi = counts.reduce((s, c) => s + (c - 2000) ** 2 / 2000, 0);
    expect(chi).toBeLessThan(27.88); // p = 0.001, df = 9
  });
  it("reports entropy", () => {
    expect(generatorEntropyBits({ ...DEFAULT_GENERATOR, length: 20 })).toBeGreaterThan(110);
  });
});

const NOW = new Date("2026-12-06T00:00:00Z");
function login(id: string, password: string, changed = "2026-11-01T00:00:00Z"): VaultItem {
  return { id, kind: "login", title: id, tags: [], favorite: false, createdAt: changed, updatedAt: changed,
    username: "u", password, urls: [], passwordChangedAt: changed };
}

describe("audit", () => {
  it("flags weak, reused and old passwords", () => {
    const f = auditItems([
      login("a", "password123"),
      login("b", "Tr0ub4dor&3-long-enough"),
      login("c", "Tr0ub4dor&3-long-enough"),
      login("d", "Another-Strong-Pass-99", "2025-01-01T00:00:00Z"),
    ], NOW);
    expect(f).toContainEqual({ itemId: "a", type: "weak_password" });
    expect(f.filter((x) => x.type === "reused_password").map((x) => x.itemId).sort()).toEqual(["b", "c"]);
    expect(f.find((x) => x.itemId === "d")?.type).toBe("old_password");
    expect(isWeakPassword("aaaaaaaaaaaaaaaa")).toBe(true);
  });
  it("flags expiring, expired and rotation-due API keys", () => {
    const base = { tags: [], favorite: false, createdAt: "2026-09-01T00:00:00Z", updatedAt: "2026-09-01T00:00:00Z",
      kind: "apiKey" as const, provider: "OpenAI", secret: "sk-x", environment: "prod" as const };
    const f = auditItems([
      { ...base, id: "exp", title: "e", expiresAt: "2026-12-10T00:00:00Z" },
      { ...base, id: "gone", title: "g", expiresAt: "2026-12-01T00:00:00Z" },
      { ...base, id: "rot", title: "r", rotateEveryDays: 90 },
      { ...base, id: "fine", title: "f", expiresAt: "2027-06-01T00:00:00Z", rotateEveryDays: 365 },
    ], NOW);
    expect(f.map((x) => `${x.itemId}:${x.type}`).sort()).toEqual([
      "exp:api_key_expiring", "gone:api_key_expired", "rot:api_key_rotation_due",
    ]);
  });
});

describe("CSV import", () => {
  it("parses quotes, escaped quotes and newlines in fields", () => {
    expect(parseCsv('a,b\r\n"x, y","he said ""hi""\nbye"\n')).toEqual([["a", "b"], ["x, y", 'he said "hi"\nbye']]);
  });
  it("imports Chrome/Edge exports", () => {
    const r = importPasswordCsv("﻿name,url,username,password,note\nGitHub,https://github.com/login,haidar,pw1,\n,https://www.example.com,me,pw2,hello\n");
    expect(r.format).toBe("chrome");
    expect(r.drafts).toHaveLength(2);
    expect(r.drafts[1]).toMatchObject({ kind: "login", title: "example.com", password: "pw2", notes: "hello" });
  });
  it("imports Bitwarden logins and notes, reports skipped rows and unreadable TOTP", () => {
    const csv = [
      "folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp",
      'Kerja,1,login,Vercel,,,0,"https://vercel.com,https://vercel.app",me,pw,GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
      ",,note,Wifi rumah,SSID x,,0,,,,",
      ",,card,Visa,,,0,,,,",
      ",,login,Broken totp,,,0,https://a.com,u,p,???",
    ].join("\n");
    const r = importPasswordCsv(csv);
    expect(r.format).toBe("bitwarden");
    expect(r.drafts).toHaveLength(3);
    expect(r.drafts[0]).toMatchObject({ title: "Vercel", favorite: true, tags: ["Kerja"], urls: ["https://vercel.com", "https://vercel.app"] });
    expect(r.drafts[0].kind === "login" && r.drafts[0].totp?.secret).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(r.drafts[1]).toMatchObject({ kind: "note", body: "SSID x" });
    expect(r.skipped).toEqual([{ line: 4, reason: 'unsupported type "card"' }]);
    expect(r.warnings[0].line).toBe(5);
  });
  it("rejects unknown CSV layouts", () => {
    expect(() => importPasswordCsv("foo,bar\n1,2\n")).toThrow(/Unrecognised/);
  });
});

describe("validation & summaries", () => {
  it("keeps passwordChangedAt when the password is unchanged and bumps it when changed", () => {
    const first = normalizeDraft({ kind: "login", title: "A", username: "u", password: "p1", urls: [], tags: [], favorite: false }, "id-00001", "2026-01-01T00:00:00.000Z");
    const same = normalizeDraft({ kind: "login", title: "A2", username: "u", password: "p1", urls: [], tags: [], favorite: false }, "id-00001", "2026-02-01T00:00:00.000Z", first);
    const changed = normalizeDraft({ kind: "login", title: "A", username: "u", password: "p2", urls: [], tags: [], favorite: false }, "id-00001", "2026-03-01T00:00:00.000Z", same);
    expect(same.kind === "login" && same.passwordChangedAt).toBe("2026-01-01T00:00:00.000Z");
    expect(changed.kind === "login" && changed.passwordChangedAt).toBe("2026-03-01T00:00:00.000Z");
    expect(same.createdAt).toBe("2026-01-01T00:00:00.000Z");
  });
  it("requires a title and an API key secret", () => {
    expect(() => normalizeDraft({ kind: "note", title: " ", body: "", tags: [], favorite: false }, "id-00001", "2026-01-01T00:00:00Z")).toThrow(VaultValidationError);
    expect(() => normalizeDraft({ kind: "apiKey", title: "k", provider: "x", secret: "", environment: "dev", tags: [], favorite: false }, "id-00001", "2026-01-01T00:00:00Z")).toThrow(/secret/);
  });
  it("summaries never carry secret values", () => {
    const item = normalizeDraft({ kind: "apiKey", title: "OpenAI prod", provider: "OpenAI", secret: "sk-proj-SUPERSECRETVALUE1234", environment: "prod", tags: [], favorite: false, notes: "hidden note" }, "id-00001", "2026-01-01T00:00:00Z");
    const s = JSON.stringify(toSummary(item));
    expect(s).not.toContain("SUPERSECRET");
    expect(s).not.toContain("hidden note");
    expect(toSummary(item).secretHint).toBe("1234");
    const l = normalizeDraft({ kind: "login", title: "L", username: "u", password: "TOPSECRETPW", urls: ["github.com"], tags: [], favorite: false }, "id-00002", "2026-01-01T00:00:00Z");
    expect(JSON.stringify(toSummary(l))).not.toContain("TOPSECRETPW");
    expect(toSummary(l).subtitle).toBe("u");
  });

  it("exposes a machine-readable reason + limit so the UI can localise errors", () => {
    const tooLong = () => normalizeDraft({ kind: "note", title: "N", body: "x".repeat(100_001), tags: [], favorite: false }, "id-00003", "2026-01-01T00:00:00Z");
    try { tooLong(); throw new Error("should have thrown"); } catch (e) {
      expect(e).toBeInstanceOf(VaultValidationError);
      const v = e as VaultValidationError;
      expect([v.field, v.reason, v.limit]).toEqual(["body", "too_long", 100_000]);
    }
    try { normalizeDraft({ kind: "note", title: "  ", body: "", tags: [], favorite: false }, "id-00004", "2026-01-01T00:00:00Z"); throw new Error("should have thrown"); } catch (e) {
      expect([(e as VaultValidationError).field, (e as VaultValidationError).reason]).toEqual(["title", "required"]);
    }
  });
});

import { validateTotpConfig } from "../crypto/totp";
import { sanitizeEnvVarName } from "./providerDetect";
import type { ApiKeyEnvironment, ApiKeyItem, AttachmentRef, ItemDraft, ItemSummary, VaultItem } from "./types";

export type ValidationReason =
  | "required" | "too_long" | "invalid_date" | "rotate_range" | "unknown_kind"
  | "too_large" | "too_many" | "unsupported_type" | "empty_file";

export class VaultValidationError extends Error {
  constructor(
    public readonly field: string,
    message: string,
    /** Machine-readable cause so the UI can show a localised, specific message instead of this English text. */
    public readonly reason?: ValidationReason,
    public readonly limit?: number,
  ) {
    super(message);
    this.name = "VaultValidationError";
  }
}

const MAX = { title: 200, field: 4_000, note: 100_000, tags: 30 } as const;
const ENVS: ApiKeyEnvironment[] = ["dev", "staging", "prod"];

function str(v: unknown, field: string, max: number, required = false): string {
  const s = typeof v === "string" ? v : "";
  if (required && !s.trim()) throw new VaultValidationError(field, `${field} is required.`, "required");
  if (s.length > max) throw new VaultValidationError(field, `${field} is too long.`, "too_long", max);
  return s;
}

function optIso(v: unknown, field: string): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string" || Number.isNaN(Date.parse(v))) {
    throw new VaultValidationError(field, `${field} must be a valid date.`, "invalid_date");
  }
  return new Date(v).toISOString();
}

function tags(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.map((t) => String(t).trim().slice(0, 40)).filter(Boolean))].slice(0, MAX.tags);
}

function urls(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.map((u) => String(u).trim()).filter(Boolean).slice(0, 10).map((u) => u.slice(0, 2_000));
}

/** Refs are built by the service (domain/attachments.ts); here only their shape is enforced. */
function attachmentRefs(v: unknown): AttachmentRef[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v
    .filter((r): r is AttachmentRef => {
      const x = r as Partial<AttachmentRef> | null;
      return Boolean(x) && typeof x?.id === "string" && typeof x.name === "string" && typeof x.mime === "string" &&
        Number.isInteger(x.size) && typeof x.addedAt === "string";
    })
    .map((r) => ({
      id: r.id, name: r.name, mime: r.mime, size: r.size, addedAt: r.addedAt,
      ...(r.width ? { width: r.width } : {}), ...(r.height ? { height: r.height } : {}),
    }));
  return out.length > 0 ? out : undefined;
}

/**
 * Normalise a draft from the UI into a complete item. `previous` is the stored version when editing,
 * used to keep createdAt and to bump passwordChangedAt only when the password really changed.
 */
export function normalizeDraft(draft: ItemDraft, id: string, now: string, previous?: VaultItem): VaultItem {
  const base = {
    id,
    title: str(draft.title, "title", MAX.title, true).trim(),
    tags: tags(draft.tags),
    favorite: Boolean(draft.favorite),
    notes: str(draft.notes, "notes", MAX.note) || undefined,
    attachments: attachmentRefs(draft.attachments),
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  };
  switch (draft.kind) {
    case "login": {
      const password = str(draft.password, "password", MAX.field);
      const prevPassword = previous?.kind === "login" ? previous.password : undefined;
      return {
        ...base,
        kind: "login",
        username: str(draft.username, "username", MAX.field),
        password,
        urls: urls(draft.urls),
        totp: draft.totp?.secret ? validateTotpConfig(draft.totp) : undefined,
        passwordChangedAt:
          previous?.kind === "login" && prevPassword === password ? previous.passwordChangedAt : now,
      };
    }
    case "apiKey": {
      const environment = ENVS.includes(draft.environment) ? draft.environment : "dev";
      const rotate = draft.rotateEveryDays;
      if (rotate !== undefined && (!Number.isInteger(rotate) || rotate < 1 || rotate > 3650)) {
        throw new VaultValidationError("rotateEveryDays", "Rotation interval must be 1–3650 days.", "rotate_range", 3650);
      }
      return {
        ...base,
        kind: "apiKey",
        provider: str(draft.provider, "provider", 80).trim() || "Custom",
        secret: str(draft.secret, "secret", MAX.field, true).trim(),
        keyId: str(draft.keyId, "keyId", 200).trim() || undefined,
        environment,
        scopes: Array.isArray(draft.scopes) ? tags(draft.scopes) : undefined,
        project: str(draft.project, "project", 120).trim() || undefined,
        expiresAt: optIso(draft.expiresAt, "expiresAt"),
        rotateEveryDays: rotate,
        lastRotatedAt: optIso(draft.lastRotatedAt, "lastRotatedAt"),
        envVarName: draft.envVarName ? sanitizeEnvVarName(draft.envVarName) : undefined,
      };
    }
    case "note":
      return { ...base, kind: "note", body: str(draft.body, "body", MAX.note) };
    case "image":
      if (!base.attachments) throw new VaultValidationError("attachments", "Add at least one image.", "required");
      return { ...base, kind: "image" };
    case "file":
      if (!base.attachments) throw new VaultValidationError("attachments", "Add at least one file.", "required");
      return { ...base, kind: "file" };
    default:
      throw new VaultValidationError("kind", "Unknown item type.", "unknown_kind");
  }
}

function hint(secret: string): string | undefined {
  return secret.length >= 12 ? secret.slice(-4) : undefined;
}

/** Strip secrets: the only shape that crosses from the worker to the UI for lists and details. */
export function toSummary(item: VaultItem): ItemSummary {
  const common = {
    id: item.id,
    kind: item.kind,
    title: item.title,
    tags: item.tags,
    favorite: item.favorite,
    updatedAt: item.updatedAt,
    hasNotes: Boolean(item.notes),
    ...(item.attachments?.length ? { attachments: item.attachments } : {}),
  };
  if (item.kind === "login") {
    let host = "";
    try {
      host = item.urls[0] ? new URL(/^[a-z]+:\/\//i.test(item.urls[0]) ? item.urls[0] : `https://${item.urls[0]}`).host : "";
    } catch {
      host = item.urls[0] ?? "";
    }
    return {
      ...common,
      subtitle: item.username || host,
      urls: item.urls,
      hasTotp: Boolean(item.totp),
      passwordChangedAt: item.passwordChangedAt,
    };
  }
  if (item.kind === "apiKey") {
    const k: ApiKeyItem = item;
    return {
      ...common,
      subtitle: [k.provider, k.project].filter(Boolean).join(" · "),
      provider: k.provider,
      environment: k.environment,
      secretHint: hint(k.secret),
      expiresAt: k.expiresAt,
      rotateEveryDays: k.rotateEveryDays,
      lastRotatedAt: k.lastRotatedAt,
      envVarName: k.envVarName,
      project: k.project,
      keyId: k.keyId,
      scopes: k.scopes,
    };
  }
  return { ...common, subtitle: "" };
}

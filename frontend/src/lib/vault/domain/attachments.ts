import { VaultValidationError } from "./validate";
import type { AttachmentRef } from "./types";

/**
 * Image attachments. Each image is its own encrypted record (id `att_…`) in the same store as items, so
 * backups and device sync carry it unchanged, while unlocking never has to decrypt image bytes: they are
 * opened one at a time when the user looks at them.
 */

export const ATTACHMENT_ID_PREFIX = "att_";
/** Stored as-is (no re-encoding), so originals keep their full quality. */
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_ITEM = 20;
const MAX_NAME = 200;

/** Only formats every engine renders in <img>. SVG is excluded on purpose (it can carry script). */
export type ImageMime = "image/png" | "image/jpeg" | "image/gif" | "image/webp" | "image/avif" | "image/bmp";

export const ACCEPTED_IMAGE_TYPES: readonly ImageMime[] = [
  "image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/bmp",
];

/** What the UI hands the worker for a newly picked image. */
export interface NewAttachment {
  name: string;
  bytes: Uint8Array;
  width?: number;
  height?: number;
}

/** Decrypted payload of an `att_…` record. */
export interface AttachmentPayload {
  type: "fk-attachment";
  v: 1;
  id: string;
  itemId: string;
  mime: ImageMime;
  data: string;
}

export function isAttachmentId(id: string): boolean {
  return id.startsWith(ATTACHMENT_ID_PREFIX);
}

const ascii = (b: Uint8Array, at: number, s: string) => [...s].every((ch, i) => b[at + i] === ch.charCodeAt(0));

/** Decide the type from the file's magic bytes; the browser-reported type and the extension are not trusted. */
export function sniffImageMime(b: Uint8Array): ImageMime | null {
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, "PNG\r\n")) return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 6 && (ascii(b, 0, "GIF87a") || ascii(b, 0, "GIF89a"))) return "image/gif";
  if (b.length >= 12 && ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP")) return "image/webp";
  if (b.length >= 12 && ascii(b, 4, "ftyp") && (ascii(b, 8, "avif") || ascii(b, 8, "avis"))) return "image/avif";
  if (b.length >= 2 && ascii(b, 0, "BM")) return "image/bmp";
  return null;
}

export function sanitizeAttachmentName(name: unknown): string {
  const base = String(name ?? "").split(/[\\/]/).pop() ?? "";
  const clean = base.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_NAME);
  return clean || "image";
}

function dim(v: unknown): number | undefined {
  return Number.isInteger(v) && (v as number) > 0 && (v as number) <= 100_000 ? (v as number) : undefined;
}

/** Validate one new image and build its metadata. Throws VaultValidationError with a UI-mappable reason. */
export function buildAttachmentRef(file: NewAttachment, id: string, now: string): { ref: AttachmentRef; mime: ImageMime } {
  const bytes = file?.bytes;
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) {
    throw new VaultValidationError("attachments", "The image is empty.", "unsupported_type");
  }
  if (bytes.length > MAX_ATTACHMENT_BYTES) {
    throw new VaultValidationError("attachments", "The image is too large.", "too_large", MAX_ATTACHMENT_BYTES);
  }
  const mime = sniffImageMime(bytes);
  if (!mime) throw new VaultValidationError("attachments", "Unsupported image type.", "unsupported_type");
  return {
    mime,
    ref: {
      id,
      name: sanitizeAttachmentName(file.name),
      mime,
      size: bytes.length,
      width: dim(file.width),
      height: dim(file.height),
      addedAt: now,
    },
  };
}

/**
 * The attachment list stored on an item: only refs the item already had (so a draft can drop images but never
 * invent or re-point them), plus the freshly built ones. A draft without an `attachments` field keeps them all.
 */
export function mergeAttachmentRefs(kept: unknown, previous: AttachmentRef[], added: AttachmentRef[]): AttachmentRef[] {
  const wanted = Array.isArray(kept)
    ? new Set(kept.map((r) => (r as AttachmentRef | null)?.id).filter(Boolean))
    : new Set(previous.map((r) => r.id));
  const out = [...previous.filter((r) => wanted.has(r.id)), ...added];
  if (out.length > MAX_ATTACHMENTS_PER_ITEM) {
    throw new VaultValidationError("attachments", "Too many images.", "too_many", MAX_ATTACHMENTS_PER_ITEM);
  }
  return out;
}

export function validateAttachmentPayload(raw: unknown, expectedId: string): AttachmentPayload {
  const p = raw as Partial<AttachmentPayload> | null;
  if (
    !p || p.type !== "fk-attachment" || p.v !== 1 || p.id !== expectedId || typeof p.itemId !== "string" ||
    !ACCEPTED_IMAGE_TYPES.includes(p.mime as ImageMime) || typeof p.data !== "string"
  ) {
    throw new VaultValidationError("attachments", "The image record is damaged.", "unsupported_type");
  }
  return p as AttachmentPayload;
}

import { VaultValidationError } from "./validate";
import type { AttachmentRef } from "./types";

/**
 * Attachments: images and any other file. Each one is its own encrypted record (id `att_…`) in the same store
 * as items, so backups and device sync carry it unchanged, while unlocking never has to decrypt file bytes:
 * they are opened one at a time on explicit user action.
 *
 * Only images whose magic bytes match a format below are ever rendered (thumbnails, viewer). Every other file
 * is opaque: the app never opens, previews or executes it, it can only hand a copy back to the user.
 */

export const ATTACHMENT_ID_PREFIX = "att_";
/** Images are stored as-is (no re-encoding), so originals keep their full quality. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** Documents and other files. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_ITEM = 20;
const MAX_NAME = 200;
const FALLBACK_MIME = "application/octet-stream";

/** Only formats every engine renders in <img>. SVG is excluded on purpose (it can carry script). */
export type ImageMime = "image/png" | "image/jpeg" | "image/gif" | "image/webp" | "image/avif" | "image/bmp";

export const ACCEPTED_IMAGE_TYPES: readonly ImageMime[] = [
  "image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/bmp",
];

/** What the UI hands the worker for a newly picked file. */
export interface NewAttachment {
  name: string;
  bytes: Uint8Array;
  /** Browser-reported type; only kept (sanitised) for non-images, never trusted for rendering. */
  mime?: string;
  width?: number;
  height?: number;
}

/** Decrypted payload of an `att_…` record. */
export interface AttachmentPayload {
  type: "fk-attachment";
  v: 1;
  id: string;
  itemId: string;
  mime: string;
  data: string;
}

export function isAttachmentId(id: string): boolean {
  return id.startsWith(ATTACHMENT_ID_PREFIX);
}

/** True only for refs whose bytes were sniffed as a renderable image when they were stored. */
export function isImageAttachment(ref: { mime: string }): boolean {
  return ACCEPTED_IMAGE_TYPES.includes(ref.mime as ImageMime);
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

/**
 * Type label for a non-image file. A claim of a renderable image type that the bytes did not confirm is
 * dropped, so a disguised file can never reach an <img> or be treated as one.
 */
export function sanitizeFileMime(claimed: unknown): string {
  const m = typeof claimed === "string" ? claimed.trim().toLowerCase() : "";
  if (!/^[a-z0-9][a-z0-9.+-]{0,62}\/[a-z0-9][a-z0-9.+-]{0,62}$/.test(m)) return FALLBACK_MIME;
  return ACCEPTED_IMAGE_TYPES.includes(m as ImageMime) ? FALLBACK_MIME : m;
}

export function sanitizeAttachmentName(name: unknown): string {
  const base = String(name ?? "").split(/[\\/]/).pop() ?? "";
  const clean = base.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_NAME);
  return clean || "file";
}

function dim(v: unknown): number | undefined {
  return Number.isInteger(v) && (v as number) > 0 && (v as number) <= 100_000 ? (v as number) : undefined;
}

/**
 * Validate one new file and build its metadata. `imagesOnly` is set for "Image" items, whose gallery holds
 * nothing else. Throws VaultValidationError with a UI-mappable reason.
 */
export function buildAttachmentRef(
  file: NewAttachment,
  id: string,
  now: string,
  opts: { imagesOnly?: boolean } = {}
): { ref: AttachmentRef; mime: string } {
  const bytes = file?.bytes;
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) {
    throw new VaultValidationError("attachments", "The file is empty.", "empty_file");
  }
  const image = sniffImageMime(bytes);
  if (!image && opts.imagesOnly) {
    throw new VaultValidationError("attachments", "Unsupported image type.", "unsupported_type");
  }
  const limit = image ? MAX_IMAGE_BYTES : MAX_FILE_BYTES;
  if (bytes.length > limit) {
    throw new VaultValidationError("attachments", "The file is too large.", "too_large", limit);
  }
  const mime = image ?? sanitizeFileMime(file.mime);
  return {
    mime,
    ref: {
      id,
      name: sanitizeAttachmentName(file.name),
      mime,
      size: bytes.length,
      ...(image ? { width: dim(file.width), height: dim(file.height) } : {}),
      addedAt: now,
    },
  };
}

/**
 * The attachment list stored on an item: only refs the item already had (so a draft can drop files but never
 * invent or re-point them), plus the freshly built ones. A draft without an `attachments` field keeps them all.
 */
export function mergeAttachmentRefs(kept: unknown, previous: AttachmentRef[], added: AttachmentRef[]): AttachmentRef[] {
  const wanted = Array.isArray(kept)
    ? new Set(kept.map((r) => (r as AttachmentRef | null)?.id).filter(Boolean))
    : new Set(previous.map((r) => r.id));
  const out = [...previous.filter((r) => wanted.has(r.id)), ...added];
  if (out.length > MAX_ATTACHMENTS_PER_ITEM) {
    throw new VaultValidationError("attachments", "Too many attachments.", "too_many", MAX_ATTACHMENTS_PER_ITEM);
  }
  return out;
}

export function validateAttachmentPayload(raw: unknown, expectedId: string): AttachmentPayload {
  const p = raw as Partial<AttachmentPayload> | null;
  if (
    !p || p.type !== "fk-attachment" || p.v !== 1 || p.id !== expectedId || typeof p.itemId !== "string" ||
    typeof p.mime !== "string" || typeof p.data !== "string"
  ) {
    throw new VaultValidationError("attachments", "The attachment record is damaged.", "unsupported_type");
  }
  return p as AttachmentPayload;
}

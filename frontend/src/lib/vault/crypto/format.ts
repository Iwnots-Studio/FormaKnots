import { VaultCryptoError } from "./bytes";
import { validateKdfParams, type KdfParams } from "./kdf";
import type { EncryptedRecord, WrappedBytes } from "./envelope";

export const VAULT_FORMAT = "fkvault";
export const VAULT_VERSION = 1;

export interface VaultHeader {
  format: typeof VAULT_FORMAT;
  version: typeof VAULT_VERSION;
  kdf: KdfParams;
  /** Separate salt for the Recovery Key KEK, so changing the password keeps the Recovery Key valid. */
  recoverySalt: string;
  wraps: {
    password: WrappedBytes;
    recovery: WrappedBytes;
  };
  /**
   * Optional device-bound quick unlock (fingerprint / Windows Hello). The VK is wrapped under a random
   * quick key that only the platform authenticator can release. Never exported in backups.
   */
  quick?: { wrap: WrappedBytes; enrolledAt: string };
  createdAt: string;
  updatedAt: string;
}

export interface Tombstone {
  id: string;
  deletedAt: string;
}

/** Portable backup (.fkvault). Everything sensitive is already ciphertext. */
export interface VaultExportFile {
  format: typeof VAULT_FORMAT;
  version: typeof VAULT_VERSION;
  kind: "backup";
  exportedAt: string;
  header: VaultHeader;
  items: EncryptedRecord[];
  tombstones: Tombstone[];
}

const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

function isB64(v: unknown): v is string {
  return typeof v === "string" && v.length > 0 && v.length % 4 === 0 && B64_RE.test(v);
}

function isIso(v: unknown): v is string {
  return typeof v === "string" && !Number.isNaN(Date.parse(v));
}

function validateWrap(w: unknown, label: string): WrappedBytes {
  const x = w as Partial<WrappedBytes> | null;
  if (!x || x.alg !== "A256GCM" || !isB64(x.iv) || !isB64(x.ct)) {
    throw new VaultCryptoError("invalid_format", `Vault header is damaged (${label}).`);
  }
  return { alg: "A256GCM", iv: x.iv, ct: x.ct };
}

export function validateHeader(raw: unknown): VaultHeader {
  const h = raw as Partial<VaultHeader> | null;
  if (!h || typeof h !== "object" || h.format !== VAULT_FORMAT) {
    throw new VaultCryptoError("invalid_format", "This is not a FormaKnot vault.");
  }
  if (h.version !== VAULT_VERSION) {
    throw new VaultCryptoError(
      "unsupported_version",
      `Vault version ${String(h.version)} is not supported by this app version.`
    );
  }
  if (!h.wraps || !isIso(h.createdAt) || !isIso(h.updatedAt) || !isB64(h.recoverySalt)) {
    throw new VaultCryptoError("invalid_format", "Vault header is incomplete.");
  }
  let quick: VaultHeader["quick"];
  const q = (h as { quick?: { wrap?: unknown; enrolledAt?: unknown } }).quick;
  if (q && isIso(q.enrolledAt)) {
    try {
      quick = { wrap: validateWrap(q.wrap, "quick"), enrolledAt: q.enrolledAt };
    } catch {
      quick = undefined; // a damaged quick wrap only disables quick unlock
    }
  }
  return {
    format: VAULT_FORMAT,
    version: VAULT_VERSION,
    kdf: validateKdfParams(h.kdf),
    recoverySalt: h.recoverySalt,
    wraps: {
      password: validateWrap(h.wraps.password, "password"),
      recovery: validateWrap(h.wraps.recovery, "recovery"),
    },
    ...(quick ? { quick } : {}),
    createdAt: h.createdAt,
    updatedAt: h.updatedAt,
  };
}

/** Device-bound data must never leave the device in a backup. */
export function stripQuick(h: VaultHeader): VaultHeader {
  const { quick: _quick, ...rest } = h;
  void _quick;
  return rest;
}

export function validateRecord(raw: unknown): EncryptedRecord {
  const r = raw as Partial<EncryptedRecord> | null;
  if (
    !r || typeof r.id !== "string" || !ID_RE.test(r.id) ||
    !Number.isInteger(r.rev) || (r.rev as number) < 1 ||
    !isIso(r.updatedAt) || !isB64(r.iv) || !isB64(r.ct)
  ) {
    throw new VaultCryptoError("invalid_format", "A vault record is damaged.");
  }
  return { id: r.id, rev: r.rev as number, updatedAt: r.updatedAt, iv: r.iv, ct: r.ct };
}

export function validateExportFile(raw: unknown): VaultExportFile {
  const f = raw as Partial<VaultExportFile> | null;
  if (!f || f.format !== VAULT_FORMAT || f.kind !== "backup") {
    throw new VaultCryptoError("invalid_format", "This file is not a FormaKnot vault backup (.fkvault).");
  }
  if (f.version !== VAULT_VERSION) {
    throw new VaultCryptoError("unsupported_version", "This backup was made by a newer app version.");
  }
  if (!Array.isArray(f.items) || !Array.isArray(f.tombstones) || !isIso(f.exportedAt)) {
    throw new VaultCryptoError("invalid_format", "The backup file is incomplete.");
  }
  return {
    format: VAULT_FORMAT,
    version: VAULT_VERSION,
    kind: "backup",
    exportedAt: f.exportedAt,
    header: validateHeader(f.header),
    items: f.items.map(validateRecord),
    tombstones: f.tombstones.map((t) => {
      const x = t as Partial<Tombstone>;
      if (typeof x?.id !== "string" || !ID_RE.test(x.id) || !isIso(x.deletedAt)) {
        throw new VaultCryptoError("invalid_format", "A deletion marker in the backup is damaged.");
      }
      return { id: x.id, deletedAt: x.deletedAt };
    }),
  };
}

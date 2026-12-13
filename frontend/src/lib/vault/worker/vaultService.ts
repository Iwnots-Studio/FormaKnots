import { fromB64, toB64, VaultCryptoError } from "../crypto/bytes";
import { decryptRecord, encryptRecord, type EncryptedRecord, type VaultKey } from "../crypto/envelope";
import { stripQuick, validateExportFile, VAULT_FORMAT, VAULT_VERSION, type Tombstone, type VaultExportFile, type VaultHeader } from "../crypto/format";
import type { KdfParams } from "../crypto/kdf";
import { generateTotp } from "../crypto/totp";
import {
  changeMasterPassword,
  createVault,
  enrollQuickUnlock,
  quickUnlockState,
  revokeQuickUnlock,
  rotateRecoveryKey,
  unlockWithPassword,
  unlockWithQuickKey,
  unlockWithRecoveryKey,
  verifyMasterPassword,
} from "../core";
import {
  ATTACHMENT_ID_PREFIX,
  buildAttachmentRef,
  isAttachmentId,
  mergeAttachmentRefs,
  validateAttachmentPayload,
  type AttachmentPayload,
  type NewAttachment,
} from "../domain/attachments";
import { auditItems, type AuditFinding } from "../domain/audit";
import { importPasswordCsv, type CsvFormat } from "../domain/csvImport";
import { sanitizeEnvVarName } from "../domain/providerDetect";
import type { ItemDraft, ItemSummary, SecretField, VaultItem } from "../domain/types";
import { normalizeDraft, toSummary } from "../domain/validate";
import type { VaultRepository } from "../ports";

/**
 * Everything that touches the Vault Key. Runs inside vault.worker.ts; the UI talks to it only
 * through the RPC protocol. Kept free of worker globals so it can be unit-tested directly.
 */

/** Same site + username + password = the same login for import de-duplication (title is ignored on purpose). */
function loginDupKey(it: { title: string; urls: string[]; username: string; password: string }): string {
  const raw = (it.urls[0] ?? "").trim().toLowerCase();
  let site = raw;
  try {
    site = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(raw) ? raw : `https://${raw}`).hostname.replace(/^www\./, "");
  } catch {
    /* keep raw */
  }
  return [site || it.title.trim().toLowerCase(), it.username.trim().toLowerCase(), it.password].join("\u0000");
}

export class VaultStateError extends Error {
  constructor(public readonly code: "locked" | "exists" | "missing" | "not_found" | "wrong_password" | "quick_unavailable", message: string) {
    super(message);
    this.name = "VaultStateError";
  }
}

export interface VaultServiceDeps {
  now?: () => Date;
  newId?: () => string;
  /** Fixed KDF params (tests); production calibrates on the device. */
  kdf?: () => KdfParams;
}

interface Entry {
  item: VaultItem;
  rev: number;
}

export interface UnlockResult {
  summaries: ItemSummary[];
  findings: AuditFinding[];
  /** Records that failed their integrity check (shown to the user, never silently dropped). */
  corruptIds: string[];
}

export interface ImportReport {
  added: number;
  updated: number;
  deleted: number;
  skipped: Array<{ line: number; reason: string }>;
  warnings: Array<{ line: number; reason: string }>;
  format?: CsvFormat | "fkvault";
}

function sortSummaries(list: ItemSummary[]): ItemSummary[] {
  return list.sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.title.localeCompare(b.title));
}

function csvCell(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function envValue(v: string): string {
  return `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\$/g, "\\$").replace(/\r?\n/g, "\\n")}"`;
}

export function createVaultService(repo: VaultRepository, deps: VaultServiceDeps = {}) {
  const now = deps.now ?? (() => new Date());
  const newId = deps.newId ?? (() => crypto.randomUUID());

  let header: VaultHeader | null = null;
  let vk: VaultKey | null = null;
  let entries = new Map<string, Entry>();

  function requireUnlocked(): { header: VaultHeader; vk: VaultKey } {
    if (!header || !vk) throw new VaultStateError("locked", "The vault is locked.");
    return { header, vk };
  }

  function requireEntry(id: string): Entry {
    const e = entries.get(id);
    if (!e) throw new VaultStateError("not_found", "Item not found.");
    return e;
  }

  function summaries(): ItemSummary[] {
    return sortSummaries([...entries.values()].map((e) => toSummary(e.item)));
  }

  async function loadAll(h: VaultHeader, key: VaultKey): Promise<UnlockResult> {
    const records = await repo.listItemRecords();
    const next = new Map<string, Entry>();
    const corruptIds: string[] = [];
    for (const rec of records) {
      if (isAttachmentId(rec.id)) continue; // repositories that cannot range-skip them
      try {
        next.set(rec.id, { item: await decryptRecord<VaultItem>(key, rec), rev: rec.rev });
      } catch {
        corruptIds.push(rec.id);
      }
    }
    header = h;
    vk = key;
    entries = next;
    return { summaries: summaries(), findings: auditItems([...next.values()].map((e) => e.item), now()), corruptIds };
  }

  async function loadHeader(): Promise<VaultHeader> {
    const h = await repo.getHeader();
    if (!h) throw new VaultStateError("missing", "No vault exists on this device yet.");
    return h;
  }

  async function writeEntry(item: VaultItem, rev: number): Promise<EncryptedRecord> {
    const { vk: key } = requireUnlocked();
    return encryptRecord(key, item.id, rev, item, item.updatedAt);
  }

  return {
    async status(): Promise<{ exists: boolean; unlocked: boolean }> {
      return { exists: Boolean(await repo.getHeader()), unlocked: Boolean(vk) };
    },

    async create(password: string): Promise<{ recoveryKey: string } & UnlockResult> {
      if (await repo.getHeader()) throw new VaultStateError("exists", "A vault already exists on this device.");
      const created = await createVault(password, { kdf: deps.kdf?.(), now: now() });
      await repo.putHeader(created.header);
      const result = await loadAll(created.header, created.vaultKey);
      return { recoveryKey: created.recoveryKeyDisplay, ...result };
    },

    async unlock(password: string): Promise<UnlockResult> {
      const h = await loadHeader();
      return loadAll(h, await unlockWithPassword(h, password));
    },

    async unlockWithRecovery(recoveryKey: string): Promise<UnlockResult> {
      const h = await loadHeader();
      return loadAll(h, await unlockWithRecoveryKey(h, recoveryKey));
    },

    /**
     * Forgot-password flow as ONE operation: verify the Recovery Key, set the new master password,
     * persist, and only then report the vault as unlocked. (Doing unlock + change as two calls let a
     * fast "Lock" terminate the worker between them and silently drop the new password.)
     */
    async resetPasswordWithRecovery(recoveryKey: string, newPassword: string): Promise<UnlockResult> {
      const h = await loadHeader();
      const changed = await changeMasterPassword(h, { recoveryKey }, newPassword, { kdf: deps.kdf?.(), now: now() });
      const next = revokeQuickUnlock(changed.header);
      await repo.putHeader(next);
      return loadAll(next, changed.vaultKey);
    },

    lock(): void {
      header = null;
      vk = null;
      entries = new Map();
    },

    list(): ItemSummary[] {
      requireUnlocked();
      return summaries();
    },

    audit(): AuditFinding[] {
      requireUnlocked();
      return auditItems([...entries.values()].map((e) => e.item), now());
    },

    /** One secret value, on explicit user action (reveal / copy). */
    getSecret(id: string, field: SecretField): string {
      requireUnlocked();
      const item = requireEntry(id).item;
      switch (field) {
        case "password":
          return item.kind === "login" ? item.password : "";
        case "secret":
          return item.kind === "apiKey" ? item.secret : "";
        case "body":
          return item.kind === "note" ? item.body : "";
        case "notes":
          return item.notes ?? "";
        case "totp":
          return item.kind === "login" && item.totp ? item.totp.secret : "";
        default:
          return "";
      }
    },

    /** Full item for the editor (the user opened "Edit"). */
    getItem(id: string): VaultItem {
      requireUnlocked();
      return structuredClone(requireEntry(id).item);
    },

    async totp(id: string): Promise<{ code: string; secondsRemaining: number; period: number } | null> {
      requireUnlocked();
      const item = requireEntry(id).item;
      if (item.kind !== "login" || !item.totp) return null;
      const r = await generateTotp(item.totp, now().getTime());
      return { ...r, period: item.totp.period };
    },

    /**
     * Save an item. `added` are new files/images (stored as their own encrypted records); `draft.attachments` lists
     * the existing attachments to keep — the ones left out are deleted in the same transaction.
     */
    async upsert(draft: ItemDraft, added: NewAttachment[] = []): Promise<ItemSummary> {
      const { vk: key } = requireUnlocked();
      const id = draft.id && entries.has(draft.id) ? draft.id : newId();
      const prev = entries.get(id);
      const ts = now().toISOString();
      const prevRefs = prev?.item.attachments ?? [];
      const built = (Array.isArray(added) ? added : []).map((file) => ({
        file,
        ...buildAttachmentRef(file, `${ATTACHMENT_ID_PREFIX}${newId()}`, ts, { imagesOnly: draft.kind === "image" }),
      }));
      const refs = mergeAttachmentRefs(draft.attachments, prevRefs, built.map((b) => b.ref));
      const item = normalizeDraft({ ...draft, attachments: refs }, id, ts, prev?.item);
      const rev = (prev?.rev ?? 0) + 1;
      const records = [await writeEntry(item, rev)];
      for (const b of built) {
        const payload: AttachmentPayload = {
          type: "fk-attachment", v: 1, id: b.ref.id, itemId: id, mime: b.mime, data: toB64(b.file.bytes),
        };
        records.push(await encryptRecord(key, b.ref.id, 1, payload, ts));
      }
      const keptIds = new Set(refs.map((r) => r.id));
      const dropped = prevRefs.filter((r) => !keptIds.has(r.id)).map((r) => ({ id: r.id, deletedAt: ts }));
      await repo.putMany(records, dropped);
      entries.set(id, { item, rev });
      return toSummary(item);
    },

    async remove(id: string): Promise<void> {
      requireUnlocked();
      const { item } = requireEntry(id);
      const ts = now().toISOString();
      const attachmentTombs = (item.attachments ?? []).map((r) => ({ id: r.id, deletedAt: ts }));
      if (attachmentTombs.length > 0) await repo.putMany([], [{ id, deletedAt: ts }, ...attachmentTombs]);
      else await repo.deleteRecord(id, ts);
      entries.delete(id);
    },

    /**
     * One decrypted attachment, on explicit user action (opening an image, saving a file). Only attachments an
     * item still lists. The type comes from the item's ref (sniffed for images when stored).
     */
    async getAttachment(attachmentId: string): Promise<{ name: string; mime: string; bytes: Uint8Array }> {
      const { vk: key } = requireUnlocked();
      let owner: { itemId: string; name: string; mime: string } | null = null;
      for (const e of entries.values()) {
        const ref = e.item.attachments?.find((r) => r.id === attachmentId);
        if (ref) owner = { itemId: e.item.id, name: ref.name, mime: ref.mime };
      }
      if (!owner) throw new VaultStateError("not_found", "Attachment not found.");
      const rec = await repo.getRecord(attachmentId);
      if (!rec) throw new VaultStateError("not_found", "Attachment not found.");
      const payload = validateAttachmentPayload(await decryptRecord(key, rec), attachmentId);
      if (payload.itemId !== owner.itemId) throw new VaultCryptoError("tampered", "The attachment belongs to another item.");
      return { name: owner.name, mime: owner.mime, bytes: fromB64(payload.data) };
    },

    async markRotated(id: string): Promise<ItemSummary> {
      requireUnlocked();
      const e = requireEntry(id);
      if (e.item.kind !== "apiKey") throw new VaultStateError("not_found", "Only API keys can be rotated.");
      const ts = now().toISOString();
      const item: VaultItem = { ...e.item, lastRotatedAt: ts, updatedAt: ts };
      await repo.putRecord(await writeEntry(item, e.rev + 1));
      entries.set(id, { item, rev: e.rev + 1 });
      return toSummary(item);
    },

    async verifyPassword(password: string): Promise<boolean> {
      const { header: h } = requireUnlocked();
      return verifyMasterPassword(h, password);
    },

    async changePassword(proof: { password: string } | { recoveryKey: string }, nextPassword: string): Promise<void> {
      const { header: h } = requireUnlocked();
      const changed = await changeMasterPassword(h, proof, nextPassword, { kdf: deps.kdf?.(), now: now() });
      const next = revokeQuickUnlock(changed.header);
      await repo.putHeader(next);
      header = next;
      vk = changed.vaultKey;
    },

    /** Works while locked: the unlock screen needs it to decide whether to offer the fingerprint button. */
    async quickStatus(): Promise<{ enrolled: boolean; expired: boolean; enrolledAt?: string }> {
      const h = await repo.getHeader();
      return h ? quickUnlockState(h, now()) : { enrolled: false, expired: false };
    },

    /** Master password required. Returns the quick key (base64) for the platform authenticator to seal. */
    async enrollQuick(password: string): Promise<string> {
      const { header: h } = requireUnlocked();
      const enrolled = await enrollQuickUnlock(h, password, { now: now() });
      await repo.putHeader(enrolled.header);
      header = enrolled.header;
      return enrolled.quickKeyB64;
    },

    async unlockWithQuick(quickKeyB64: string): Promise<UnlockResult> {
      const h = await loadHeader();
      try {
        return loadAll(h, await unlockWithQuickKey(h, quickKeyB64, now()));
      } catch (err) {
        if (err instanceof VaultCryptoError && err.code === "wrong_key") {
          throw new VaultStateError("quick_unavailable", "Quick unlock is unavailable; use the master password.");
        }
        throw err;
      }
    },

    async revokeQuick(): Promise<void> {
      const h = await loadHeader();
      const next = revokeQuickUnlock(h);
      if (next === h) return;
      await repo.putHeader(next);
      if (header) header = next;
    },

    async rotateRecovery(password: string): Promise<string> {
      const { header: h } = requireUnlocked();
      const rotated = await rotateRecoveryKey(h, password, { now: now() });
      await repo.putHeader(rotated.header);
      header = rotated.header;
      return rotated.recoveryKeyDisplay;
    },

    /** Encrypted backup (.fkvault). Safe to store anywhere; still needs the password to open. */
    async exportBackup(): Promise<string> {
      const { header: h } = requireUnlocked();
      const file: VaultExportFile = {
        format: VAULT_FORMAT,
        version: VAULT_VERSION,
        kind: "backup",
        exportedAt: now().toISOString(),
        header: stripQuick(h),
        items: await repo.listRecords(),
        tombstones: await repo.listTombstones(),
      };
      return JSON.stringify(file);
    },

    /**
     * Merge a .fkvault backup (this vault or another one). Items are decrypted with the backup's own
     * password, then re-encrypted under this vault's key. Newer updatedAt wins; tombstones win over
     * older items.
     */
    async importBackup(fileText: string, backupPassword: string): Promise<ImportReport> {
      requireUnlocked();
      let parsed: unknown;
      try {
        parsed = JSON.parse(fileText);
      } catch {
        throw new VaultCryptoError("invalid_format", "The backup file is not valid JSON.");
      }
      const file = validateExportFile(parsed);
      const backupKey = await unlockWithPassword(file.header, backupPassword);
      const localTombs = new Map((await repo.listTombstones()).map((t) => [t.id, t.deletedAt]));
      const report: ImportReport = { added: 0, updated: 0, deleted: 0, skipped: [], warnings: [], format: "fkvault" };
      const toWrite: EncryptedRecord[] = [];
      const staged = new Map<string, Entry>();
      const { vk: key } = requireUnlocked();
      const backupImages = new Map(file.items.filter((r) => isAttachmentId(r.id)).map((r) => [r.id, r]));
      const imageTombs: Tombstone[] = [];

      for (const [index, rec] of file.items.entries()) {
        if (isAttachmentId(rec.id)) continue; // copied below, together with the item that lists it
        let item: VaultItem;
        try {
          item = await decryptRecord<VaultItem>(backupKey, rec);
        } catch {
          report.skipped.push({ line: index + 1, reason: "damaged record" });
          continue;
        }
        const local = entries.get(item.id);
        const tomb = localTombs.get(item.id);
        if (tomb && tomb >= item.updatedAt) continue;
        if (local && local.item.updatedAt >= item.updatedAt) continue;
        const rev = (local?.rev ?? 0) + 1;
        toWrite.push(await writeEntry(item, rev));
        staged.set(item.id, { item, rev });
        // Images: re-encrypt the ones this vault does not have yet; drop local ones the newer version no longer lists.
        for (const ref of item.attachments ?? []) {
          if (await repo.getRecord(ref.id)) continue;
          const src = backupImages.get(ref.id);
          try {
            if (!src) throw new Error("missing");
            const payload = validateAttachmentPayload(await decryptRecord(backupKey, src), ref.id);
            if (payload.itemId !== item.id) throw new Error("foreign");
            toWrite.push(await encryptRecord(key, ref.id, 1, payload, src.updatedAt));
          } catch {
            report.warnings.push({ line: index + 1, reason: `attachment "${ref.name}" is missing or damaged in the backup` });
          }
        }
        const keep = new Set((item.attachments ?? []).map((r) => r.id));
        for (const r of local?.item.attachments ?? []) {
          if (!keep.has(r.id)) imageTombs.push({ id: r.id, deletedAt: item.updatedAt });
        }
        if (local) report.updated += 1;
        else report.added += 1;
      }
      const tombsToApply: Tombstone[] = [];
      for (const t of file.tombstones) {
        const local = entries.get(t.id);
        if (local && t.deletedAt > local.item.updatedAt && !staged.has(t.id)) {
          tombsToApply.push(t);
          for (const r of local.item.attachments ?? []) imageTombs.push({ id: r.id, deletedAt: t.deletedAt });
          report.deleted += 1;
        }
      }
      await repo.putMany(toWrite, [...tombsToApply, ...imageTombs]);
      for (const [id, e] of staged) entries.set(id, e);
      for (const t of tombsToApply) entries.delete(t.id);
      return report;
    },

    async importCsv(text: string): Promise<ImportReport> {
      requireUnlocked();
      const parsed = importPasswordCsv(text);
      const ts = now().toISOString();
      const records: EncryptedRecord[] = [];
      const staged: Entry[] = [];
      const skipped = [...parsed.skipped];
      // Importing the same browser export twice (or Chrome then Edge) must not double every login.
      const seen = new Set<string>();
      for (const e of entries.values()) if (e.item.kind === "login") seen.add(loginDupKey(e.item));
      for (const [i, draft] of parsed.drafts.entries()) {
        try {
          const item = normalizeDraft({ ...draft, id: undefined }, newId(), ts);
          if (item.kind === "login") {
            const key = loginDupKey(item);
            if (seen.has(key)) {
              skipped.push({ line: i + 2, reason: "duplicate" });
              continue;
            }
            seen.add(key);
          }
          records.push(await writeEntry(item, 1));
          staged.push({ item, rev: 1 });
        } catch (err) {
          skipped.push({ line: i + 2, reason: err instanceof Error ? err.message : "invalid row" });
        }
      }
      await repo.putMany(records, []);
      for (const e of staged) entries.set(e.item.id, e);
      return { added: staged.length, updated: 0, deleted: 0, skipped, warnings: parsed.warnings, format: parsed.format };
    },

    /**
     * Plaintext export, re-authenticated. CSV uses the Chrome layout (re-importable almost anywhere);
     * "env" emits API keys as KEY="value" lines.
     */
    async exportPlain(password: string, format: "csv" | "env"): Promise<string> {
      const { header: h } = requireUnlocked();
      if (!(await verifyMasterPassword(h, password))) {
        throw new VaultStateError("wrong_password", "Master password is incorrect.");
      }
      const items = [...entries.values()].map((e) => e.item);
      if (format === "csv") {
        const lines = ["name,url,username,password,note"];
        for (const it of items) {
          if (it.kind !== "login") continue;
          lines.push([it.title, it.urls[0] ?? "", it.username, it.password, it.notes ?? ""].map(csvCell).join(","));
        }
        return lines.join("\n") + "\n";
      }
      const used = new Set<string>();
      const lines = ["# Exported from FormaKnot Vault — contains live secrets. Do not commit."];
      for (const it of items) {
        if (it.kind !== "apiKey") continue;
        let name = sanitizeEnvVarName(it.envVarName || it.title);
        for (let n = 2; used.has(name); n += 1) name = `${sanitizeEnvVarName(it.envVarName || it.title)}_${n}`;
        used.add(name);
        lines.push(`${name}=${envValue(it.secret)}`);
      }
      return lines.join("\n") + "\n";
    },

    async destroy(password: string): Promise<void> {
      const { header: h } = requireUnlocked();
      if (!(await verifyMasterPassword(h, password))) {
        throw new VaultStateError("wrong_password", "Master password is incorrect.");
      }
      await repo.destroy();
      header = null;
      vk = null;
      entries = new Map();
    },
  };
}

export type VaultService = ReturnType<typeof createVaultService>;

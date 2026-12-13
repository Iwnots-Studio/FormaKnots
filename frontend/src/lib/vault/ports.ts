import type { EncryptedRecord } from "./crypto/envelope";
import type { Tombstone, VaultHeader } from "./crypto/format";

/** Persistence port for the vault. Implementations only ever see ciphertext. */
export interface VaultRepository {
  getHeader(): Promise<VaultHeader | null>;
  putHeader(header: VaultHeader): Promise<void>;
  /** Every record, items and image attachments alike (backups, sync). */
  listRecords(): Promise<EncryptedRecord[]>;
  /** Item records only: unlocking must not read every image's ciphertext. */
  listItemRecords(): Promise<EncryptedRecord[]>;
  getRecord(id: string): Promise<EncryptedRecord | null>;
  putRecord(record: EncryptedRecord): Promise<void>;
  /** Removes the record and writes a tombstone in one transaction. */
  deleteRecord(id: string, deletedAt: string): Promise<void>;
  listTombstones(): Promise<Tombstone[]>;
  /** Atomically write many records/tombstones (imports). */
  putMany(records: EncryptedRecord[], tombstones: Tombstone[]): Promise<void>;
  /** Wipe the whole vault (user-initiated "Delete vault"). */
  destroy(): Promise<void>;
}

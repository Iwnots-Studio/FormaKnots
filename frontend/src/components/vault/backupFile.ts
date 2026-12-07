"use client";

import { saveExportedBlob, type ExportOutcome } from "@/lib/platform/runtime";

/**
 * Vault exports bypass addHistoryEntry() on purpose: history stores output blobs in plain IndexedDB.
 */
export function saveVaultTextFile(text: string, filename: string, mime: string): Promise<ExportOutcome> {
  return saveExportedBlob(new Blob([text], { type: mime }), filename);
}

export function stamp(): string {
  return new Date().toISOString().slice(0, 10);
}

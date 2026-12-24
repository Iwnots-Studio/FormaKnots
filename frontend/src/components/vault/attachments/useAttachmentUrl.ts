"use client";

import { useEffect, useState } from "react";
import { useVaultSession } from "@/lib/vault/VaultSessionContext";

export interface OpenedImage {
  url: string;
  name: string;
  mime: string;
  blob: Blob;
}

/**
 * Decrypts one image in the vault worker and exposes it as a blob: URL for as long as the caller is mounted.
 * The URL is revoked on unmount, so locking the vault (which unmounts the workspace) drops the plaintext.
 * Remount (change `key`) to switch images.
 */
export function useAttachmentUrl(attachmentId: string): { image: OpenedImage | null; failed: boolean } {
  const { getAttachment } = useVaultSession();
  const [image, setImage] = useState<OpenedImage | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    getAttachment(attachmentId)
      .then((a) => {
        if (cancelled) return;
        const blob = new Blob([a.bytes as Uint8Array<ArrayBuffer>], { type: a.mime });
        url = URL.createObjectURL(blob);
        setImage({ url, name: a.name, mime: a.mime, blob });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [attachmentId, getAttachment]);

  return { image, failed };
}

export function formatBytes(n: number, locale: string): string {
  const fmt = (v: number) => v.toLocaleString(locale === "id" ? "id-ID" : "en-US", { maximumFractionDigits: 1 });
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${fmt(n / 1024)} KB`;
  return `${fmt(n / (1024 * 1024))} MB`;
}

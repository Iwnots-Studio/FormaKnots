"use client";

import { RELEASES_REPO } from "@/lib/updates/constants";
import { getAndroidBridge, getPlatformKind, invokeTauriCommand } from "./runtime";

const ALLOWED_PATH_ROOT = `/${RELEASES_REPO}/releases`;

/**
 * Only FormaKnot's own GitHub releases may be opened from the update screen (ADR-006 D6).
 * The same rule is enforced again natively (Rust `open_release_url`, Java `openExternalUrl`).
 */
export function isAllowedReleaseUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.hostname !== "github.com") return false;
  if (u.port || u.username || u.password) return false;
  if (u.search || u.hash) return false;
  if (u.pathname.split("/").some((seg) => seg === ".." || seg === ".")) return false;
  return u.pathname === ALLOWED_PATH_ROOT || u.pathname.startsWith(`${ALLOWED_PATH_ROOT}/`);
}

/** Opens a release URL in the system browser. Resolves `false` when refused or unsupported. */
export async function openReleaseUrl(url: string): Promise<boolean> {
  if (!isAllowedReleaseUrl(url)) return false;
  const kind = getPlatformKind();
  try {
    if (kind === "tauri") {
      await invokeTauriCommand("open_release_url", { url });
      return true;
    }
    if (kind === "capacitor") {
      return getAndroidBridge()?.openExternalUrl?.(url) === true;
    }
    if (typeof window === "undefined") return false;
    return window.open(url, "_blank", "noopener,noreferrer") !== null;
  } catch {
    return false;
  }
}

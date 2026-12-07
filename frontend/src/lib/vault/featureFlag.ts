import { getPlatformKind, type PlatformKind } from "@/lib/platform/runtime";

/**
 * ADR-004: the vault runs only inside the native shells (Tauri desktop, Capacitor Android).
 * Hosted web and PWA builds never load the vault worker, because a server could ship different
 * JavaScript on any visit. The only exception is `next dev` with NEXT_PUBLIC_VAULT_DEV=1, used for
 * local development and e2e tests; it is ignored in production builds.
 */
export function isVaultSupportedFor(
  kind: PlatformKind,
  env: { nodeEnv?: string; vaultDevFlag?: string }
): boolean {
  if (kind === "tauri" || kind === "capacitor") return true;
  return env.nodeEnv === "development" && env.vaultDevFlag === "1";
}

export function isVaultSupported(): boolean {
  if (typeof window === "undefined") return false;
  return isVaultSupportedFor(getPlatformKind(), {
    nodeEnv: process.env.NODE_ENV,
    vaultDevFlag: process.env.NEXT_PUBLIC_VAULT_DEV,
  });
}

import type { NativeOs } from "@/lib/platform/nativeOs";
import type { ReleaseAsset } from "./githubReleases";

const PATTERNS: Record<Exclude<NativeOs, "ios">, RegExp[]> = {
  windows: [/_x64-setup\.exe$/i],
  macos: [/\.dmg$/i],
  linux: [/\.AppImage$/i, /\.deb$/i],
  // `app-release.apk` is the signed build; never offer an unsigned APK.
  android: [/^app-release\.apk$/i, /\.apk$/i],
};

/** Picks the installer for this OS. `null` means "send the user to the release page". */
export function pickPrimaryAsset(assets: ReleaseAsset[], os: NativeOs | null): ReleaseAsset | null {
  if (!os || os === "ios") return null;
  const candidates = assets.filter((a) => !/unsigned/i.test(a.name));
  for (const re of PATTERNS[os]) {
    const hit = candidates.find((a) => re.test(a.name));
    if (hit) return hit;
  }
  return null;
}

export function findChecksumsAsset(assets: ReleaseAsset[]): ReleaseAsset | null {
  return assets.find((a) => a.name === "SHA256SUMS.txt") ?? null;
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

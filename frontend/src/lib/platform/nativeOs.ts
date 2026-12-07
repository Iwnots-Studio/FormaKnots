"use client";

import { getPlatformKind } from "./runtime";

export type NativeOs = "windows" | "macos" | "linux" | "android" | "ios";

/** Classifies a user-agent string. Android is tested first because its UA also contains "Linux". */
export function osFromUserAgent(ua: string): NativeOs | null {
  if (/android/i.test(ua)) return "android";
  if (/iphone|ipad|ipod/i.test(ua)) return "ios";
  if (/windows/i.test(ua)) return "windows";
  if (/macintosh|mac os x/i.test(ua)) return "macos";
  if (/linux|x11/i.test(ua)) return "linux";
  return null;
}

/** OS of the installed app, or `null` on web (where updates are handled by the host) / unknown. */
export function getNativeOs(): NativeOs | null {
  if (getPlatformKind() === "web") return null;
  if (typeof navigator === "undefined") return null;
  return osFromUserAgent(navigator.userAgent);
}

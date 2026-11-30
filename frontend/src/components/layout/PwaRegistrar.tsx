"use client";

import { useEffect } from "react";
import { getPlatformKind, initPlatformRuntime } from "@/lib/platform/runtime";

export function PwaRegistrar() {
  useEffect(() => {
    void initPlatformRuntime();

    if (
      typeof window === "undefined" ||
      getPlatformKind() !== "web" ||
      !("serviceWorker" in navigator) ||
      (window.location.hostname === "localhost" && process.env.NODE_ENV === "development")
    ) {
      return;
    }
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Service worker registration is progressive; ignore errors in restricted frames.
    });
  }, []);

  return null;
}

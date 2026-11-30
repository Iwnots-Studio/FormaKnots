"use client";

import { useEffect } from "react";

export function PwaRegistrar() {
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      window.location.hostname === "localhost" && process.env.NODE_ENV === "development"
    ) {
      return;
    }
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Service worker registration is progressive; ignore errors in restricted frames.
    });
  }, []);

  return null;
}

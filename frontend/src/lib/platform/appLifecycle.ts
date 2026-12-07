"use client";

/**
 * App foreground/background signal across runtimes. Capacitor exposes App.appStateChange
 * (registered through the native bridge); web and Tauri fall back to document visibility.
 */

interface CapacitorAppPlugin {
  addListener?: (
    event: "appStateChange",
    cb: (state: { isActive: boolean }) => void
  ) => Promise<{ remove: () => Promise<void> | void }> | { remove: () => Promise<void> | void };
}

export function onAppBackgroundChange(cb: (inBackground: boolean) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onVisibility = () => cb(document.visibilityState === "hidden");
  document.addEventListener("visibilitychange", onVisibility);

  let removeNative: (() => void) | null = null;
  const app = (window as unknown as { Capacitor?: { Plugins?: { App?: CapacitorAppPlugin } } }).Capacitor
    ?.Plugins?.App;
  if (app?.addListener) {
    Promise.resolve(app.addListener("appStateChange", ({ isActive }) => cb(!isActive)))
      .then((handle) => {
        removeNative = () => void handle.remove();
      })
      .catch(() => undefined);
  }
  return () => {
    document.removeEventListener("visibilitychange", onVisibility);
    removeNative?.();
  };
}

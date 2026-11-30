"use client";

import { writeToOutputFolder } from "./outputFolder";

export type PlatformKind = "web" | "tauri" | "capacitor";

interface TauriInternals {
  invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

interface CapacitorPluginBridge {
  Filesystem?: {
    writeFile: (opts: {
      path: string;
      data: string;
      directory: string;
      recursive?: boolean;
    }) => Promise<{ uri: string }>;
  };
  Share?: {
    share: (opts: {
      title?: string;
      text?: string;
      url?: string;
      dialogTitle?: string;
    }) => Promise<unknown>;
  };
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: CapacitorPluginBridge;
}

interface AndroidSharedBridge {
  consumeSharedFilesJson?: () => string;
}

export interface RuntimeWorkerConfig {
  baseUrl: string;
  ipcToken?: string;
}

const CUSTOM_WORKER_URL_KEY = "formaknot_custom_worker_url";
const CUSTOM_WORKER_TOKEN_KEY = "formaknot_custom_worker_token";

let resolvedDesktopWorker: RuntimeWorkerConfig | null = null;
let initPromise: Promise<RuntimeWorkerConfig | null> | null = null;
let cachedWorkerReachable: boolean | null = null;

export function getCachedWorkerReachable(): boolean | null {
  return cachedWorkerReachable;
}

export function setCachedWorkerReachable(reachable: boolean): void {
  if (cachedWorkerReachable === reachable) return;
  cachedWorkerReachable = reachable;
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent !== "undefined") {
    window.dispatchEvent(new CustomEvent("formaknot:worker-reachability-changed"));
  }
}

export function hasConfiguredWorkerEndpoint(): boolean {
  const kind = getPlatformKind();
  if (kind === "tauri") return true;
  if (getCustomWorkerConfig()?.baseUrl) return true;
  if (process.env.NEXT_PUBLIC_API_URL?.trim()) return true;
  return kind === "web";
}

/**
 * Probe whether a FastAPI Worker backend is currently reachable.
 * Returns `false` immediately on Capacitor Mobile/Tablet when no custom LAN/Cloud URL is configured.
 */
export async function probeWorkerAvailability(timeoutMs = 1500): Promise<boolean> {
  const kind = getPlatformKind();
  if (kind === "capacitor" && !getCustomWorkerConfig()?.baseUrl && !process.env.NEXT_PUBLIC_API_URL?.trim()) {
    setCachedWorkerReachable(false);
    return false;
  }

  if (kind === "tauri") {
    try {
      await ensureDesktopWorkerReady(8000);
      setCachedWorkerReachable(true);
      return true;
    } catch {
      // fall through to direct /health ping just in case custom URL or default port responded
    }
  }

  const baseUrl = resolveRuntimeApiBaseUrl();
  if (!baseUrl || (kind === "tauri" && baseUrl === "http://127.0.0.1:8000" && !resolvedDesktopWorker)) {
    setCachedWorkerReachable(false);
    return false;
  }

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(`${baseUrl}/api/v1/health`, {
      cache: "no-store",
      signal: controller?.signal,
      headers: getWorkerAuthHeaders(),
    });
    const ok = res.ok;
    setCachedWorkerReachable(ok);
    return ok;
  } catch {
    setCachedWorkerReachable(false);
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function getTauri(): TauriInternals | null {
  if (typeof window === "undefined") return null;
  const candidate = (window as unknown as { __TAURI_INTERNALS__?: TauriInternals })
    .__TAURI_INTERNALS__;
  return candidate && typeof candidate.invoke === "function" ? candidate : null;
}

function getCapacitor(): CapacitorGlobal | null {
  if (typeof window === "undefined") return null;
  const candidate = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  return candidate?.isNativePlatform?.() ? candidate : null;
}

/** Identify whether the UI runs on Web, Tauri Desktop, or Capacitor Mobile/Tablet. */
export function getPlatformKind(): PlatformKind {
  if (getTauri()) return "tauri";
  if (getCapacitor()) return "capacitor";
  return "web";
}

function getBrowserStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> | null {
  if (typeof window === "undefined") return null;
  const winStorage = (window as unknown as { localStorage?: Storage }).localStorage;
  if (winStorage) return winStorage;
  return typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : null;
}

export function getCustomWorkerConfig(): RuntimeWorkerConfig | null {
  const storage = getBrowserStorage();
  if (!storage) return null;
  try {
    const rawUrl = storage.getItem(CUSTOM_WORKER_URL_KEY)?.trim().replace(/\/$/, "");
    if (!rawUrl) return null;
    const rawToken = storage.getItem(CUSTOM_WORKER_TOKEN_KEY)?.trim() || undefined;
    return { baseUrl: rawUrl, ipcToken: rawToken };
  } catch {
    return null;
  }
}

export function setCustomWorkerConfig(url: string | null, token?: string | null): void {
  const storage = getBrowserStorage();
  if (!storage) return;
  try {
    const cleaned = url?.trim().replace(/\/$/, "") || "";
    if (!cleaned) {
      storage.removeItem?.(CUSTOM_WORKER_URL_KEY);
      storage.removeItem?.(CUSTOM_WORKER_TOKEN_KEY);
    } else {
      storage.setItem(CUSTOM_WORKER_URL_KEY, cleaned);
      if (token?.trim()) {
        storage.setItem(CUSTOM_WORKER_TOKEN_KEY, token.trim());
      } else {
        storage.removeItem?.(CUSTOM_WORKER_TOKEN_KEY);
      }
    }
    if (typeof window.dispatchEvent === "function" && typeof CustomEvent !== "undefined") {
      window.dispatchEvent(new CustomEvent("formaknot:worker-config-changed"));
    }
  } catch {
    // ignore storage limits
  }
}

function pullAndroidSharedFiles(): void {
  if (typeof window === "undefined") return;
  const bridge = (window as unknown as { FormaKnotAndroid?: AndroidSharedBridge }).FormaKnotAndroid;
  const raw = bridge?.consumeSharedFilesJson?.();
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw) as Array<{ name: string; mime?: string; data_base64: string }>;
    if (Array.isArray(parsed) && parsed.length > 0) {
      dispatchDecodedNativeFiles(parsed);
    }
  } catch {
    // ignore malformed bridge payloads
  }
}

interface WorkerEndpointResponse {
  base_url?: string;
  ipc_token?: string;
  ready?: boolean;
}

/** Wait briefly when Tauri sidecar cold-extracts before treating worker as offline. */
export async function ensureDesktopWorkerReady(maxWaitMs = 15000): Promise<void> {
  const tauri = getTauri();
  if (!tauri) return;
  if (resolvedDesktopWorker?.baseUrl) return;

  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    try {
      const ep = await tauri.invoke<WorkerEndpointResponse>("get_worker_endpoint");
      if (ep?.base_url && (ep.ready ?? true)) {
        resolvedDesktopWorker = {
          baseUrl: ep.base_url.replace(/\/$/, ""),
          ipcToken: ep.ipc_token,
        };
        if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
          window.dispatchEvent(new CustomEvent("formaknot:worker-config-changed"));
        }
        return;
      }
    } catch {
      // retry until deadline while sidecar finishes warming up
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  throw Object.assign(new Error("DESKTOP_WORKER_WARMING_UP"), {
    code: "desktop_worker_warming_up",
  });
}

/** Initialize platform-specific IPC worker endpoints & incoming native OS files. */
export async function initPlatformRuntime(): Promise<RuntimeWorkerConfig | null> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const tauri = getTauri();
    if (tauri) {
      try {
        const ep = await tauri.invoke<WorkerEndpointResponse>("get_worker_endpoint");
        if (ep?.base_url && (ep.ready ?? true)) {
          resolvedDesktopWorker = {
            baseUrl: ep.base_url.replace(/\/$/, ""),
            ipcToken: ep.ipc_token,
          };
          window.dispatchEvent(new CustomEvent("formaknot:worker-config-changed"));
        }
      } catch {
        // fallback cleanly to configured default URL
      }

      try {
        const incoming = await tauri.invoke<
          Array<{ name: string; mime?: string; data_base64: string }>
        >("take_launch_files");
        if (Array.isArray(incoming) && incoming.length > 0) {
          dispatchDecodedNativeFiles(incoming);
        }
      } catch {
        // optional desktop launch args command
      }
    }

    if (typeof window !== "undefined") {
      pullAndroidSharedFiles();
      window.addEventListener("formaknot:android-shared-ready", pullAndroidSharedFiles);
    }

    return resolvedDesktopWorker;
  })();

  return initPromise;
}

export function resolveRuntimeApiBaseUrl(): string {
  if (resolvedDesktopWorker?.baseUrl) {
    return resolvedDesktopWorker.baseUrl;
  }
  const custom = getCustomWorkerConfig();
  if (custom?.baseUrl) {
    return custom.baseUrl;
  }
  const configured = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");
  if (configured) return configured;
  if (getTauri()) {
    return "http://127.0.0.1:8000";
  }
  if (typeof window !== "undefined" && window.location) {
    const proto = window.location.protocol === "https:" ? "https:" : "http:";
    const host = window.location.hostname || "127.0.0.1";
    return `${proto}//${host}:8000`;
  }
  return "http://127.0.0.1:8000";
}

export function getRuntimeAuthToken(): string | undefined {
  return resolvedDesktopWorker?.ipcToken || getCustomWorkerConfig()?.ipcToken;
}

export function getWorkerAuthHeaders(): Record<string, string> {
  const token = getRuntimeAuthToken();
  return token ? { "X-FormaKnot-Token": token } : {};
}

export function appendWorkerTokenQuery(rawUrl: string): string {
  const token = getRuntimeAuthToken();
  if (!token) return rawUrl;
  const sep = rawUrl.includes("?") ? "&" : "?";
  return `${rawUrl}${sep}token=${encodeURIComponent(token)}`;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  const chunk = 0x8000;
  let binary = "";
  for (let i = 0; i < buf.length; i += chunk) {
    binary += String.fromCharCode(...buf.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Save/download/share exported Blob appropriately on Web, Tauri Desktop, or Capacitor Mobile/Tablet. */
export async function saveExportedBlob(
  blob: Blob,
  filename: string
): Promise<"saved" | "shared" | "downloaded" | "cancelled"> {
  try {
    const savedAs = await writeToOutputFolder(blob, filename);
    if (savedAs) {
      window.dispatchEvent(new CustomEvent("formaknot:file-saved", { detail: { name: savedAs } }));
      return "saved";
    }
  } catch {
    // folder unavailable (moved, permission revoked): fall back to the normal save flow
  }

  const tauri = getTauri();
  if (tauri) {
    try {
      const base64Data = await blobToBase64(blob);
      const saved = await tauri.invoke<boolean>("save_exported_file", {
        suggestedName: filename,
        base64Data,
      });
      return saved ? "saved" : "cancelled";
    } catch {
      // fall through to standard browser download if dialog command unavailable
    }
  }

  const cap = getCapacitor();
  if (cap?.Plugins?.Filesystem && cap?.Plugins?.Share) {
    try {
      const base64Data = await blobToBase64(blob);
      const safeName = filename.replace(/[<>:"/\\|?*]+/g, "_");
      const written = await cap.Plugins.Filesystem.writeFile({
        path: safeName,
        data: base64Data,
        directory: "CACHE",
        recursive: true,
      });
      await cap.Plugins.Share.share({
        title: safeName,
        url: written.uri,
        dialogTitle: safeName,
      });
      return "shared";
    } catch {
      // fall through cleanly
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return "downloaded";
}

export function dispatchDecodedNativeFiles(
  entries: Array<{ name: string; mime?: string; data_base64: string }>
): void {
  if (typeof window === "undefined") return;
  const files = entries.map((entry) => {
    const bin = atob(entry.data_base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new File([bytes], entry.name, { type: entry.mime || "application/octet-stream" });
  });
  window.dispatchEvent(new CustomEvent("formaknot:native-files", { detail: { files } }));
}

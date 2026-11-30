"use client";

/**
 * Optional output folder for every exported file.
 * - Web (Chromium): File System Access directory handle, persisted in IndexedDB.
 * - Desktop (Tauri): folder picked natively; the path lives on the Rust side.
 * - Android (Capacitor): Documents/FormaKnot.
 * Without a folder, callers fall back to the normal download / share flow.
 */
import { openDB } from "idb";

type DirHandle = {
  name: string;
  getFileHandle: (name: string, opts?: { create?: boolean }) => Promise<{
    createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
  }>;
  queryPermission?: (opts: { mode: "readwrite" }) => Promise<PermissionState>;
  requestPermission?: (opts: { mode: "readwrite" }) => Promise<PermissionState>;
};

type TauriInvoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
type CapFilesystem = {
  writeFile: (o: { path: string; data: string; directory: string; recursive?: boolean }) => Promise<{ uri: string }>;
};

export const OUTPUT_FOLDER_EVENT = "formaknot:output-folder-changed";
const CAP_FLAG_KEY = "formaknot_output_documents";
const DB = "formaknot_output_folder";

function tauriInvoke(): TauriInvoke | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { __TAURI_INTERNALS__?: { invoke: TauriInvoke } };
  return w.__TAURI_INTERNALS__?.invoke ?? null;
}

function capFilesystem(): CapFilesystem | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: { Filesystem?: CapFilesystem } } })
    .Capacitor;
  return cap?.isNativePlatform?.() ? cap.Plugins?.Filesystem ?? null : null;
}

const db = () =>
  openDB(DB, 1, {
    upgrade(d) {
      d.createObjectStore("handles");
    },
  });

async function storedHandle(): Promise<DirHandle | null> {
  try {
    return ((await (await db()).get("handles", "output")) as DirHandle | undefined) ?? null;
  } catch {
    return null;
  }
}

const notify = () => window.dispatchEvent(new Event(OUTPUT_FOLDER_EVENT));

/** Whether this platform can write into a user-chosen folder. */
export function canPickOutputFolder(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(tauriInvoke() || capFilesystem() || "showDirectoryPicker" in window);
}

/** Display label of the current output folder, or null when files go to the default download/share flow. */
export async function getOutputFolderLabel(): Promise<string | null> {
  const invoke = tauriInvoke();
  if (invoke) return (await invoke<string | null>("get_output_dir").catch(() => null)) ?? null;
  if (capFilesystem()) return localStorage.getItem(CAP_FLAG_KEY) === "1" ? "Documents/FormaKnot" : null;
  return (await storedHandle())?.name ?? null;
}

export async function pickOutputFolder(): Promise<string | null> {
  const invoke = tauriInvoke();
  let label: string | null = null;
  if (invoke) {
    label = await invoke<string | null>("pick_output_dir");
  } else if (capFilesystem()) {
    localStorage.setItem(CAP_FLAG_KEY, "1");
    label = "Documents/FormaKnot";
  } else if ("showDirectoryPicker" in window) {
    try {
      const picker = (window as unknown as { showDirectoryPicker: (o: { mode: "readwrite"; id?: string }) => Promise<DirHandle> })
        .showDirectoryPicker;
      const handle = await picker({ mode: "readwrite", id: "formaknot-output" });
      await (await db()).put("handles", handle, "output");
      label = handle.name;
    } catch {
      return null; // user cancelled the picker
    }
  }
  notify();
  return label;
}

export async function clearOutputFolder(): Promise<void> {
  const invoke = tauriInvoke();
  if (invoke) await invoke("clear_output_dir").catch(() => undefined);
  localStorage.removeItem(CAP_FLAG_KEY);
  await (await db()).delete("handles", "output").catch(() => undefined);
  notify();
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Strip characters no file system accepts. */
export function safeFileName(name: string): string {
  const cleaned = name.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, "_").replace(/^\.+/, "").trim();
  return cleaned || "formaknot_output";
}

/** Pick a non-colliding name: "a.pdf" -> "a (1).pdf". */
export function nextFreeName(name: string, taken: (candidate: string) => boolean): string {
  if (!taken(name)) return name;
  const dot = name.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let n = 1; ; n++) {
    const candidate = `${stem} (${n})${ext}`;
    if (!taken(candidate)) return candidate;
  }
}

/**
 * Write into the chosen output folder.
 * Returns the saved file name, or null when no folder is set (or permission was refused) so the caller falls back.
 */
export async function writeToOutputFolder(blob: Blob, fileName: string): Promise<string | null> {
  const name = safeFileName(fileName);
  const invoke = tauriInvoke();
  if (invoke) {
    const dir = await invoke<string | null>("get_output_dir").catch(() => null);
    if (!dir) return null;
    return invoke<string>("save_to_output_dir", { fileName: name, base64Data: await blobToBase64(blob) });
  }

  const fsCap = capFilesystem();
  if (fsCap) {
    if (localStorage.getItem(CAP_FLAG_KEY) !== "1") return null;
    await fsCap.writeFile({ path: `FormaKnot/${name}`, data: await blobToBase64(blob), directory: "DOCUMENTS", recursive: true });
    return name;
  }

  const handle = await storedHandle();
  if (!handle) return null;
  const perm = (await handle.queryPermission?.({ mode: "readwrite" })) ?? "granted";
  if (perm !== "granted" && (await handle.requestPermission?.({ mode: "readwrite" })) !== "granted") return null;

  // Probe for collisions (getFileHandle without create throws when missing).
  const existing = new Set<string>();
  let candidate = name;
  for (;;) {
    try {
      await handle.getFileHandle(candidate);
      existing.add(candidate);
      candidate = nextFreeName(name, (c) => existing.has(c));
    } catch {
      break;
    }
  }
  const writable = await (await handle.getFileHandle(candidate, { create: true })).createWritable();
  await writable.write(blob);
  await writable.close();
  return candidate;
}

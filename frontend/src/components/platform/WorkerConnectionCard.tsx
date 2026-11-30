"use client";

import { useEffect, useState } from "react";
import { Check, Link2, RotateCcw, Server } from "lucide-react";
import { fetchWorkerCapabilities } from "@/lib/api/client";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import {
  getCustomWorkerConfig,
  getPlatformKind,
  resolveRuntimeApiBaseUrl,
  setCustomWorkerConfig,
} from "@/lib/platform/runtime";

export function WorkerConnectionCard() {
  const { locale } = useAppPrefs();
  const [urlInput, setUrlInput] = useState(() => getCustomWorkerConfig()?.baseUrl || "");
  const [tokenInput, setTokenInput] = useState(() => getCustomWorkerConfig()?.ipcToken || "");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [activeBase, setActiveBase] = useState("");
  const [platform, setPlatform] = useState("web");

  useEffect(() => {
    const sync = () => {
      setPlatform(getPlatformKind());
      setActiveBase(resolveRuntimeApiBaseUrl());
    };
    sync();
    window.addEventListener("formaknot:worker-config-changed", sync);
    return () => window.removeEventListener("formaknot:worker-config-changed", sync);
  }, []);

  const handleSaveAndTest = async () => {
    setCustomWorkerConfig(urlInput || null, tokenInput || null);
    setActiveBase(resolveRuntimeApiBaseUrl());
    const caps = await fetchWorkerCapabilities();
    if (caps) {
      setStatusMsg(
        locale === "id"
          ? `Terhubung ke Worker (${caps.modes.pdf_compress} · ${caps.modes.media}).`
          : `Connected to Worker (${caps.modes.pdf_compress} · ${caps.modes.media}).`
      );
    } else {
      setStatusMsg(
        locale === "id"
          ? "Endpoint disimpan. Worker offline — mode Browser-Lokal tetap berjalan penuh."
          : "Endpoint saved. Worker offline — Browser-Local tools still work offline."
      );
    }
  };

  const handleReset = () => {
    setUrlInput("");
    setTokenInput("");
    setCustomWorkerConfig(null, null);
    setActiveBase(resolveRuntimeApiBaseUrl());
    setStatusMsg(
      locale === "id"
        ? "Pengaturan dikembalikan ke worker default."
        : "Reset to default worker endpoint."
    );
  };

  return (
    <div className="mt-8 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link2 className="h-5 w-5 text-blue-600" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
            {locale === "id"
              ? "Konfigurasi Worker Lokal / Hybrid (Desktop, Tablet & Mobile)"
              : "Local / Remote Worker Pairing (Desktop, Tablet & Mobile)"}
          </h2>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
          <Server className="h-3 w-3 text-blue-600" aria-hidden="true" />
          {platform.toUpperCase()} · {activeBase || "..."}
        </span>
      </div>

      <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
        {locale === "id"
          ? "Pada aplikasi Desktop, sidecar Python berjalan otomatis secara lokal. Pada Android/iPad/Mobile, Anda dapat membiarkannya kosong (100% On-Device Browser/WASM) atau mengisi URL Worker Docker / LAN pribadi Anda."
          : "Desktop builds manage the local Python sidecar automatically. On Android, iPad, or Web, leave blank for 100% On-Device execution or point to your private LAN / Docker FormaKnot Worker URL."}
      </p>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          Worker API Base URL
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="http://192.168.1.25:8000"
            className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </label>
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          Optional IPC / Access Token
          <input
            type="password"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Optional token"
            className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </label>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => void handleSaveAndTest()}
          className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
        >
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          {locale === "id" ? "Simpan & Uji Koneksi" : "Save & Test Connection"}
        </button>
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset
        </button>
        {statusMsg && (
          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            {statusMsg}
          </span>
        )}
      </div>
    </div>
  );
}

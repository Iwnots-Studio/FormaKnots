"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { Kbd } from "@/components/ui/Button";

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

export function ShortcutsOverlay() {
  const { locale } = useAppPrefs();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "?" && !isTyping(e.target)) setOpen((v) => !v);
      else if (e.key === "Escape") setOpen(false);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("formaknot:open-shortcuts", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("formaknot:open-shortcuts", onOpen);
    };
  }, []);

  if (!open) return null;
  const id = locale === "id";
  const groups: [string, [string[], string][]][] = [
    [
      id ? "Umum" : "General",
      [
        [["Ctrl", "K"], id ? "Cari tool & aksi" : "Search tools & actions"],
        [["?"], id ? "Tampilkan pintasan ini" : "Show these shortcuts"],
        [["Esc"], id ? "Tutup dialog" : "Close dialog"],
      ],
    ],
    [
      id ? "Workspace" : "Workspace",
      [
        [["Ctrl", "Enter"], id ? "Jalankan proses" : "Run processing"],
        [["Ctrl", "O"], id ? "Tambah file" : "Add files"],
        [["Ctrl", "Shift", "S"], id ? "Simpan semua hasil" : "Save all results"],
        [["["], id ? "Tampilkan/sembunyikan panel file" : "Toggle files panel"],
        [["]"], id ? "Tampilkan/sembunyikan inspector" : "Toggle inspector"],
      ],
    ],
    [
      id ? "Kolom angka" : "Number fields",
      [
        [["↑", "↓"], id ? "Naik/turun 1" : "Step ±1"],
        [["Shift", "↑"], id ? "Langkah ×10" : "Step ×10"],
        [["Alt", "↑"], id ? "Langkah ×0.1" : "Step ×0.1"],
        [["drag label"], id ? "Geser nilai seperti Figma" : "Scrub value (Figma-style)"],
        [["210/3"], id ? "Ketik rumus atau satuan (3mm)" : "Type math or units (3mm)"],
      ],
    ],
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={id ? "Pintasan keyboard" : "Keyboard shortcuts"}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
      onClick={() => setOpen(false)}
    >
      <div className="w-full max-w-md rounded-xl border border-line-strong bg-surface" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <h2 className="text-[13px] font-semibold text-fg">{id ? "Pintasan keyboard" : "Keyboard shortcuts"}</h2>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={id ? "Tutup" : "Close"}
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-fg-subtle hover:bg-surface-3 hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-4 px-4 py-3">
          {groups.map(([title, rows]) => (
            <section key={title}>
              <h3 className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-fg-subtle">{title}</h3>
              <dl className="space-y-1">
                {rows.map(([keys, desc]) => (
                  <div key={desc} className="flex items-center justify-between gap-4 text-[12.5px]">
                    <dt className="text-fg-muted">{desc}</dt>
                    <dd className="flex gap-1">
                      {keys.map((k) => (
                        <Kbd key={k}>{k}</Kbd>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

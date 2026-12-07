"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  FileStack,
  Globe,
  History,
  Layers,
  Moon,
  Search,
  Shield,
  ShieldCheck,
  Sun,
  Workflow,
  X,
} from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { CATEGORY_META, TOOLS_REGISTRY } from "@/lib/tools/registry";
import { ToolIcon } from "@/components/tools/ToolIcon";

interface PaletteItem {
  id: string;
  label: string;
  sublabel: string;
  keywords: string;
  badge?: string;
  iconName?: string;
  kind: "tool" | "page" | "action";
  href?: string;
  onSelect: () => void;
}

export function CommandPalette() {
  const router = useRouter();
  const { locale, setLocale, theme, toggleTheme, strictBrowserOnly, setStrictBrowserOnly } =
    useAppPrefs();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    const onCustomOpen = () => setOpen(true);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("formaknot:open-command-palette", onCustomOpen);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("formaknot:open-command-palette", onCustomOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => {
      setQuery("");
      setActiveIdx(0);
      inputRef.current?.focus();
    });
  }, [open]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const toolItems: PaletteItem[] = TOOLS_REGISTRY.map((tool) => {
      const targetHref = tool.routeOverride || `/tools/${tool.slug}`;
      return {
        id: `tool:${tool.slug}`,
        label: tool.title[locale],
        sublabel: tool.shortDesc[locale],
        keywords: `${tool.slug} ${tool.title.en} ${tool.title.id} ${tool.acceptedExtensions.join(" ")} ${CATEGORY_META[tool.category].label[locale]}`,
        badge: CATEGORY_META[tool.category].label[locale],
        iconName: tool.iconName,
        kind: "tool",
        href: targetHref,
        onSelect: () => {
          setOpen(false);
          router.push(targetHref);
        },
      };
    });

    const pageItems: PaletteItem[] = [
      {
        id: "page:home",
        label: locale === "id" ? "Beranda / Semua Tool" : "Home / All Tools Directory",
        sublabel: "/",
        keywords: "home tools directory smart dropzone",
        kind: "page",
        href: "/",
        onSelect: () => {
          setOpen(false);
          router.push("/");
        },
      },
      {
        id: "page:studio",
        label: "Interactive PDF Studio",
        sublabel: "/studio",
        keywords: "pdf studio rotate reorder sign stamp redact",
        kind: "page",
        href: "/studio",
        onSelect: () => {
          setOpen(false);
          router.push("/studio");
        },
      },
      {
        id: "page:pipeline",
        label: "Multi-Step Pipeline Builder",
        sublabel: "/pipeline",
        keywords: "pipeline chain workflow automate batch",
        kind: "page",
        href: "/pipeline",
        onSelect: () => {
          setOpen(false);
          router.push("/pipeline");
        },
      },
      {
        id: "page:history",
        label: locale === "id" ? "Riwayat Lokal & Unduhan" : "Local Conversion History",
        sublabel: "/history",
        keywords: "history indexeddb local outputs",
        kind: "page",
        href: "/history",
        onSelect: () => {
          setOpen(false);
          router.push("/history");
        },
      },
      {
        id: "page:sync",
        label: locale === "id" ? "Sinkronisasi antar perangkat (WiFi, QR)" : "Device-to-device sync (Wi-Fi, QR)",
        sublabel: "/sync",
        keywords: "sync sinkron sinkronisasi pair pairing qr device perangkat wifi backup",
        kind: "page",
        href: "/sync",
        onSelect: () => {
          setOpen(false);
          router.push("/sync");
        },
      },
      {
        id: "page:updates",
        label: locale === "id" ? "Pembaruan: cek versi terbaru di GitHub" : "Updates: check the latest version on GitHub",
        sublabel: "/updates",
        keywords: "update updates pembaruan versi version upgrade perbarui rilis release github",
        kind: "page",
        href: "/updates",
        onSelect: () => {
          setOpen(false);
          router.push("/updates");
        },
      },
      {
        id: "page:vault",
        label: locale === "id" ? "Brankas: password, API key & catatan aman" : "Vault: passwords, API keys & secure notes",
        sublabel: "/vault",
        // Item titles are deliberately NOT indexed here (shoulder-surfing, see ARCHITECTURE_VAULT_REMINDERS.md §9).
        keywords: "vault brankas password kata sandi api key token secret 2fa totp credential kredensial",
        kind: "page",
        href: "/vault",
        onSelect: () => {
          setOpen(false);
          router.push("/vault");
        },
      },
      {
        id: "action:reminders",
        label: locale === "id" ? "Buka Pengingat" : "Open Reminders",
        sublabel: locale === "id" ? "Lonceng" : "Bell",
        keywords: "reminder pengingat lonceng bell jadwal ingatkan tunda snooze",
        kind: "page",
        href: "#",
        onSelect: () => {
          setOpen(false);
          window.dispatchEvent(new Event("formaknot:open-reminders"));
        },
      },
      {
        id: "action:new-reminder",
        label: locale === "id" ? "Buat Pengingat baru" : "Create new Reminder",
        sublabel: locale === "id" ? "Pengingat" : "Reminders",
        keywords: "reminder pengingat baru buat tambah new create add",
        kind: "page",
        href: "#",
        onSelect: () => {
          setOpen(false);
          window.dispatchEvent(new Event("formaknot:new-reminder"));
        },
      },
      {
        id: "page:compare",
        label: "FormaKnot vs Smallpdf",
        sublabel: "/compare/formaknot-vs-smallpdf",
        keywords: "compare smallpdf alternatives privacy pricing",
        kind: "page",
        href: "/compare/formaknot-vs-smallpdf",
        onSelect: () => {
          setOpen(false);
          router.push("/compare/formaknot-vs-smallpdf");
        },
      },
    ];

    const actionItems: PaletteItem[] = [
      {
        id: "action:theme",
        label:
          theme === "dark"
            ? locale === "id"
              ? "Ubah ke Mode Terang"
              : "Switch to Light Theme"
            : locale === "id"
              ? "Ubah ke Mode Gelap"
              : "Switch to Dark Theme",
        sublabel: "Action • Appearance",
        keywords: "theme dark light mode appearance",
        kind: "action",
        onSelect: () => {
          toggleTheme();
          setOpen(false);
        },
      },
      {
        id: "action:locale",
        label: locale === "id" ? "Switch Language to English (EN)" : "Ganti Bahasa ke Indonesia (ID)",
        sublabel: "Action • Locale",
        keywords: "language locale id en english indonesia",
        kind: "action",
        onSelect: () => {
          setLocale(locale === "id" ? "en" : "id");
          setOpen(false);
        },
      },
      {
        id: "action:privacy",
        label: strictBrowserOnly
          ? locale === "id"
            ? "Matikan Mode Khusus Browser (Aktifkan Hybrid)"
            : "Disable Browser-Only Mode (Enable Hybrid Worker)"
          : locale === "id"
            ? "Aktifkan Mode Khusus Browser (0 Upload)"
            : "Enable Browser-Only Mode (Zero Uploads)",
        sublabel: "Action • Privacy",
        keywords: "privacy browser local offline hybrid",
        kind: "action",
        onSelect: () => {
          setStrictBrowserOnly(!strictBrowserOnly);
          setOpen(false);
        },
      },
    ];

    return [...toolItems, ...pageItems, ...actionItems];
  }, [locale, router, setLocale, setStrictBrowserOnly, strictBrowserOnly, theme, toggleTheme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 12);
    return allItems.filter((item) => item.keywords.toLowerCase().includes(q) || item.label.toLowerCase().includes(q));
  }, [allItems, query]);

  if (!open) return null;

  const clampedIdx = Math.min(activeIdx, Math.max(0, filtered.length - 1));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Global Command Palette"
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 px-4 pt-20 backdrop-blur-xs"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <Search className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIdx((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIdx((prev) =>
                  filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
                );
              } else if (e.key === "Enter" && filtered[clampedIdx]) {
                e.preventDefault();
                filtered[clampedIdx].onSelect();
              }
            }}
            placeholder={
              locale === "id"
                ? "Ketik nama tool, ekstensi (.epub, .zip, .pdf), halaman, atau aksi..."
                : "Jump to any tool, format (.epub, .zip, .pdf), page, or quick action..."
            }
            aria-label="Search FormaKnot commands and tools"
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close command palette"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ul className="max-h-96 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <li className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              {locale === "id" ? "Tidak ditemukan tool atau aksi yang cocok." : "No matching tools or actions found."}
            </li>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === clampedIdx;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={item.onSelect}
                    onMouseEnter={() => setActiveIdx(idx)}
                    className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                      selected
                        ? "bg-blue-50 text-blue-900 dark:bg-blue-950/70 dark:text-blue-100"
                        : "text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/70"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {item.kind === "tool" && item.iconName ? (
                          <ToolIcon name={item.iconName} className="h-4 w-4" />
                        ) : item.id === "action:theme" ? (
                          theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />
                        ) : item.id === "action:locale" ? (
                          <Globe className="h-4 w-4" />
                        ) : item.id === "action:privacy" ? (
                          <ShieldCheck className="h-4 w-4" />
                        ) : item.id === "page:studio" ? (
                          <FileStack className="h-4 w-4" />
                        ) : item.id === "page:pipeline" ? (
                          <Workflow className="h-4 w-4" />
                        ) : item.id === "page:history" ? (
                          <History className="h-4 w-4" />
                        ) : item.id === "page:compare" ? (
                          <Shield className="h-4 w-4" />
                        ) : (
                          <Layers className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{item.label}</p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {item.sublabel}
                        </p>
                      </div>
                    </div>
                    {item.badge && (
                      <span className="hidden shrink-0 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 sm:inline-block dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {item.badge}
                      </span>
                    )}
                  </button>
                </li>
              );
            })
          )}
        </ul>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
          <span>↑↓ Navigate • ↵ Open • Esc Close</span>
          <span className="font-mono">{TOOLS_REGISTRY.length} Tools Indexed</span>
        </div>
      </div>
    </div>
  );
}

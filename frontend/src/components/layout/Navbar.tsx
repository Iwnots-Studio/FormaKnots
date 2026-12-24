"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  FileStack,
  GitCompareArrows,
  History,
  Home,
  KeyRound,
  Layers,
  LayoutGrid,
  Menu,
  Moon,
  Printer,
  RefreshCw,
  ScanText,
  Search,
  Shapes,
  ShieldCheck,
  Sun,
  Workflow,
  X,
  Download,
} from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { Kbd } from "@/components/ui/Button";
import { OutputFolderChip } from "@/components/layout/OutputFolderChip";
import { ReminderBell } from "@/components/reminders/ReminderBell";
import { NavMenu, type NavMenuGroup } from "@/components/layout/NavMenu";

const ic = "h-4 w-4";

export function Navbar() {
  const pathname = usePathname();
  const { locale, setLocale, t, theme, toggleTheme, strictBrowserOnly, setStrictBrowserOnly, workerAvailable } =
    useAppPrefs();
  const [mobileOpen, setMobileOpen] = useState(false);
  const id = locale === "id";

  // The mobile tab bar's "More" opens this sheet.
  useEffect(() => {
    const open = () => setMobileOpen(true);
    window.addEventListener("formaknot:open-mobile-menu", open);
    return () => window.removeEventListener("formaknot:open-mobile-menu", open);
  }, []);

  const primary = [
    { href: "/", label: t.navTools, icon: <Layers className={ic} aria-hidden="true" /> },
    { href: "/print", label: id ? "Cetak" : "Print", icon: <Printer className={ic} aria-hidden="true" /> },
    { href: "/make", label: id ? "Buat" : "Make", icon: <Shapes className={ic} aria-hidden="true" /> },
    { href: "/scan", label: id ? "Pindai" : "Scan", icon: <ScanText className={ic} aria-hidden="true" /> },
    { href: "/studio", label: t.navStudio, icon: <FileStack className={ic} aria-hidden="true" /> },
  ];
  const more: NavMenuGroup[] = [
    {
      label: id ? "Pribadi" : "Personal",
      items: [
        { href: "/vault", label: t.navVault, icon: <KeyRound className={ic} />, hint: id ? "Kata sandi & catatan terenkripsi" : "Encrypted passwords & notes" },
        { href: "/sync", label: t.navSync, icon: <RefreshCw className={ic} />, hint: id ? "Sinkron antar perangkat lewat Wi-Fi" : "Sync your devices over Wi-Fi" },
      ],
    },
    {
      label: id ? "Alur kerja" : "Workflow",
      items: [
        { href: "/pipeline", label: t.navPipeline, icon: <Workflow className={ic} />, hint: id ? "Rangkai beberapa langkah sekaligus" : "Chain several steps in one run" },
        { href: "/history", label: t.navHistory, icon: <History className={ic} />, hint: id ? "Hasil terakhir di perangkat ini" : "Recent results on this device" },
        { href: "/updates", label: t.navUpdates, icon: <Download className={ic} /> },
        { href: "/compare/formaknot-vs-smallpdf", label: t.navCompare, icon: <GitCompareArrows className={ic} /> },
      ],
    },
  ];
  const moreHrefs = more.flatMap((g) => g.items.map((i) => i.href));
  const isActive = (href: string) => (href === "/" ? pathname === "/" || pathname.startsWith("/tools") : pathname.startsWith(href));
  const modeTone = strictBrowserOnly ? "text-ok" : workerAvailable ? "text-accent" : "text-warn";
  const openPalette = () => window.dispatchEvent(new Event("formaknot:open-command-palette"));

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/92 backdrop-blur-md">
      <nav aria-label="Primary Navigation" className="flex h-14 items-center gap-2 px-3 sm:px-5">
        <Link href="/" aria-label="FormaKnot" className="flex h-10 shrink-0 cursor-pointer items-center gap-2.5 rounded-lg pr-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-fg text-canvas">
            <Layers className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="hidden flex-col leading-none min-[380px]:flex">
            <span className="text-[15px] font-bold tracking-[-0.01em] text-fg">FormaKnot</span>
            <span className="mt-0.5 text-[10.5px] font-medium text-fg-subtle">by IWNOTS</span>
          </span>
        </Link>

        <div className="ml-3 hidden items-center gap-0.5 lg:flex">
          {primary.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-[14px] font-medium transition-colors ${
                  active ? "bg-surface-3 text-fg" : "text-fg-muted hover:bg-surface-2 hover:text-fg"
                }`}
              >
                {item.icon}
                {item.label}
              </Link>
            );
          })}
          <NavMenu label={id ? "Lainnya" : "More"} groups={more} active={moreHrefs.some((h) => pathname.startsWith(h))} />
        </div>

        <div className="ml-auto flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={openPalette}
            aria-label="Open quick command palette (Ctrl+K)"
            className="hidden h-9 cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-[13px] text-fg-subtle transition-colors hover:border-line-strong hover:text-fg-muted sm:inline-flex xl:w-60"
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden flex-1 text-left xl:inline">{id ? "Cari alat…" : "Search tools…"}</span>
            <span className="hidden xl:inline-flex">
              <Kbd>Ctrl K</Kbd>
            </span>
          </button>

          <span className="hidden 2xl:inline-flex">
            <OutputFolderChip />
          </span>

          <button
            type="button"
            onClick={() => setStrictBrowserOnly(!strictBrowserOnly)}
            aria-pressed={strictBrowserOnly}
            title={strictBrowserOnly ? t.privacyStrictOn : t.privacyStrictOff}
            aria-label={strictBrowserOnly ? t.privacyStrictOn : t.privacyStrictOff}
            className="hidden h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface px-2.5 text-[13px] text-fg-muted transition-colors hover:border-line-strong hover:text-fg md:inline-flex"
          >
            <ShieldCheck className={`h-4 w-4 shrink-0 ${modeTone}`} aria-hidden="true" />
            <span className="hidden xl:inline">{strictBrowserOnly ? t.privacyStrictOn : t.privacyStrictOff}</span>
          </button>

          <ReminderBell />

          <button
            type="button"
            onClick={() => setLocale(locale === "id" ? "en" : "id")}
            aria-label="Switch language between Indonesian and English"
            className="inline-flex h-9 min-w-9 cursor-pointer items-center justify-center rounded-lg border border-line bg-surface px-2 text-[12px] font-semibold uppercase text-fg-muted transition-colors hover:border-line-strong hover:text-fg"
          >
            {locale.toUpperCase()}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-line bg-surface text-fg-muted transition-colors hover:border-line-strong hover:text-fg"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle mobile menu"
            aria-expanded={mobileOpen}
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-line bg-surface text-fg-muted hover:text-fg lg:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </nav>

      {mobileOpen && (
        <div className="max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-t border-line bg-surface px-3 pb-4 pt-2 lg:hidden">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              openPalette();
            }}
            className="mb-1 flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 text-[15px] text-fg-muted hover:bg-surface-2"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            {id ? "Pencarian cepat" : "Quick search"}
          </button>
          {[{ label: id ? "Utama" : "Main", items: primary }, ...more].map((group) => (
            <div key={group.label} className="py-1">
              <p className="px-3 pb-1 pt-2 text-[12px] font-semibold text-fg-subtle">{group.label}</p>
              {group.items.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg px-3 text-[15px] ${
                    isActive(item.href) ? "bg-surface-3 text-fg" : "text-fg-muted hover:bg-surface-2"
                  }`}
                >
                  {item.icon}
                  {item.label}
                </Link>
              ))}
            </div>
          ))}
          <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-line px-1 pt-3">
            <button
              type="button"
              onClick={() => setStrictBrowserOnly(!strictBrowserOnly)}
              className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-[14px] text-fg-muted"
            >
              <ShieldCheck className={`h-4 w-4 ${modeTone}`} aria-hidden="true" />
              {strictBrowserOnly ? t.privacyStrictOn : t.privacyStrictOff}
            </button>
            <OutputFolderChip />
          </div>
        </div>
      )}
    </header>
  );
}

/** Bottom tab bar for phones: the five places people go most, reachable with one thumb. */
export function MobileTabBar() {
  const pathname = usePathname();
  const { locale } = useAppPrefs();
  const id = locale === "id";
  const tabs = [
    { href: "/", label: id ? "Beranda" : "Home", icon: Home, match: (p: string) => p === "/" },
    { href: "/#all-tools", label: id ? "Alat" : "Tools", icon: LayoutGrid, match: (p: string) => p.startsWith("/tools") },
    { href: "/scan", label: id ? "Pindai" : "Scan", icon: ScanText, match: (p: string) => p.startsWith("/scan") },
    { href: "/print", label: id ? "Cetak" : "Print", icon: Printer, match: (p: string) => p.startsWith("/print") },
  ];
  return (
    <nav
      aria-label={id ? "Navigasi bawah" : "Bottom navigation"}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    >
      <div className="grid grid-cols-5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = tab.match(pathname);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={`flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${active ? "text-accent" : "text-fg-muted"}`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              {tab.label}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event("formaknot:open-mobile-menu"))}
          className="flex h-14 cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-fg-muted"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
          {id ? "Lainnya" : "More"}
        </button>
      </div>
    </nav>
  );
}

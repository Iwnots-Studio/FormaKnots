"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  FileStack,
  History,
  KeyRound,
  Layers,
  Menu,
  Moon,
  Printer,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Sun,
  Workflow,
  X,
} from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { Kbd } from "@/components/ui/Button";
import { OutputFolderChip } from "@/components/layout/OutputFolderChip";
import { ReminderBell } from "@/components/reminders/ReminderBell";

export function Navbar() {
  const pathname = usePathname();
  const { locale, setLocale, t, theme, toggleTheme, strictBrowserOnly, setStrictBrowserOnly, workerAvailable } =
    useAppPrefs();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = [
    { href: "/", label: t.navTools, icon: Layers },
    { href: "/studio", label: t.navStudio, icon: FileStack },
    { href: "/print", label: locale === "id" ? "Cetak" : "Print", icon: Printer },
    { href: "/pipeline", label: t.navPipeline, icon: Workflow },
    { href: "/history", label: t.navHistory, icon: History },
    { href: "/vault", label: t.navVault, icon: KeyRound },
    { href: "/sync", label: t.navSync, icon: RefreshCw },
    { href: "/compare/formaknot-vs-smallpdf", label: t.navCompare, icon: Shield },
  ];
  const isActive = (href: string) => (href === "/" ? pathname === "/" || pathname.startsWith("/tools") : pathname.startsWith(href));
  const modeTone = strictBrowserOnly ? "text-ok" : workerAvailable ? "text-accent" : "text-warn";

  const openPalette = () => window.dispatchEvent(new Event("formaknot:open-command-palette"));

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/90 backdrop-blur-md">
      <nav aria-label="Primary Navigation" className="flex h-12 items-center gap-2 px-3 sm:px-4">
        <Link href="/" aria-label="FormaKnot" className="flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-md pr-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-[5px] bg-fg text-canvas">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="flex items-baseline gap-1.5 leading-none">
            <span className="text-[14px] font-semibold tracking-tight text-fg">FormaKnot</span>
            <span className="hidden font-mono text-[10px] text-fg-subtle sm:inline">by IWNOTS</span>
          </span>
        </Link>

        <span className="mx-1 hidden h-5 w-px bg-line lg:block" aria-hidden="true" />

        <div className="hidden items-center gap-0.5 lg:flex">
          {navLinks.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[13px] transition-colors ${
                  active ? "bg-surface-3 text-fg" : "text-fg-muted hover:bg-surface-2 hover:text-fg"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          <ReminderBell />
          <button
            type="button"
            onClick={openPalette}
            aria-label="Open quick command palette (Ctrl+K)"
            className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-md border border-line bg-surface-2 px-2 text-[12px] text-fg-subtle transition-colors hover:border-line-strong hover:text-fg-muted md:w-56"
          >
            <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden flex-1 text-left md:inline">{locale === "id" ? "Cari tool…" : "Search tools…"}</span>
            <span className="hidden md:inline-flex">
              <Kbd>Ctrl K</Kbd>
            </span>
          </button>

          <OutputFolderChip />

          <button
            type="button"
            onClick={() => setStrictBrowserOnly(!strictBrowserOnly)}
            aria-pressed={strictBrowserOnly}
            title={strictBrowserOnly ? t.privacyStrictOn : t.privacyStrictOff}
            className="hidden h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-line px-2 font-mono text-[11px] text-fg-muted transition-colors hover:border-line-strong hover:text-fg sm:inline-flex"
          >
            <span className={`h-1.5 w-1.5 rounded-full bg-current ${modeTone}`} aria-hidden="true" />
            <ShieldCheck className={`h-3.5 w-3.5 shrink-0 ${modeTone}`} aria-hidden="true" />
            <span>{strictBrowserOnly ? t.privacyStrictOn : t.privacyStrictOff}</span>
          </button>

          <button
            type="button"
            onClick={() => setLocale(locale === "id" ? "en" : "id")}
            aria-label="Switch language between Indonesian and English"
            className="inline-flex h-8 min-w-8 cursor-pointer items-center justify-center rounded-md border border-line px-1.5 font-mono text-[11px] font-medium uppercase text-fg-muted transition-colors hover:border-line-strong hover:text-fg"
          >
            {locale.toUpperCase()}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-line text-fg-muted transition-colors hover:border-line-strong hover:text-fg"
          >
            {theme === "dark" ? <Sun className="h-3.5 w-3.5" aria-hidden="true" /> : <Moon className="h-3.5 w-3.5" aria-hidden="true" />}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle mobile menu"
            aria-expanded={mobileOpen}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-line text-fg-muted hover:text-fg lg:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </nav>

      {mobileOpen && (
        <div className="border-t border-line bg-surface px-3 py-2 lg:hidden">
          <div className="flex flex-col gap-0.5">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                window.dispatchEvent(new Event("formaknot:open-command-palette"));
              }}
              className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-md px-3 text-sm text-fg-muted hover:bg-surface-2"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              {locale === "id" ? "Pencarian cepat" : "Quick search"}
            </button>
            {navLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-md px-3 text-sm ${
                    isActive(item.href) ? "bg-surface-3 text-fg" : "text-fg-muted hover:bg-surface-2"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {item.label}
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setStrictBrowserOnly(!strictBrowserOnly)}
              className="mt-1 flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-md border border-line px-3 text-xs text-fg-muted"
            >
              <ShieldCheck className={`h-4 w-4 ${modeTone}`} aria-hidden="true" />
              {strictBrowserOnly ? t.privacyStrictOn : t.privacyStrictOff}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}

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
  RefreshCw,
  Moon,
  Search,
  Shield,
  ShieldCheck,
  Sun,
  Workflow,
  X,
} from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { ReminderBell } from "@/components/reminders/ReminderBell";

export function Navbar() {
  const pathname = usePathname();
  const { locale, setLocale, t, theme, toggleTheme, strictBrowserOnly, setStrictBrowserOnly } =
    useAppPrefs();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = [
    { href: "/", label: t.navTools, icon: Layers },
    { href: "/studio", label: t.navStudio, icon: FileStack },
    { href: "/pipeline", label: t.navPipeline, icon: Workflow },
    { href: "/history", label: t.navHistory, icon: History },
    { href: "/vault", label: t.navVault, icon: KeyRound },
    { href: "/sync", label: t.navSync, icon: RefreshCw },
    { href: "/compare/formaknot-vs-smallpdf", label: t.navCompare, icon: Shield },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
      <nav
        aria-label="Primary Navigation"
        className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-8"
      >
        <Link
          href="/"
          aria-label="FormaKnot"
          className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg px-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Layers className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="hidden flex-col leading-none min-[380px]:flex">
            <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
              Forma<span className="text-blue-600 dark:text-blue-400">Knot</span>
            </span>
            <span className="text-[10px] font-semibold tracking-wider text-slate-500 dark:text-slate-400">
              by IWNOTS
            </span>
          </span>
        </Link>

        {/* Desktop Nav */}
        <div className="hidden items-center gap-0.5 xl:flex">
          {navLinks.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  active
                    ? "bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </div>

        {/* Right Utility Controls */}
        <div className="flex items-center gap-1 sm:gap-2">
          <ReminderBell />
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("formaknot:open-command-palette"))}
            aria-label="Open quick command palette (Ctrl+K)"
            className="hidden min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-600 sm:inline-flex hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden md:inline font-mono text-[11px]">Ctrl+K</span>
          </button>

          <button
            type="button"
            onClick={() => setStrictBrowserOnly(!strictBrowserOnly)}
            aria-pressed={strictBrowserOnly}
            title={strictBrowserOnly ? t.privacyStrictOn : t.privacyStrictOff}
            className={`hidden min-h-[44px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold sm:inline-flex focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
              strictBrowserOnly
                ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            }`}
          >
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{strictBrowserOnly ? t.privacyStrictOn : t.privacyStrictOff}</span>
          </button>

          <button
            type="button"
            onClick={() => setLocale(locale === "id" ? "en" : "id")}
            aria-label="Switch language between Indonesian and English"
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold uppercase text-slate-700 transition-colors duration-200 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            {locale.toUpperCase()}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors duration-200 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4 text-slate-700" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle mobile menu"
            aria-expanded={mobileOpen}
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 xl:hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </nav>

      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 xl:hidden dark:border-slate-800 dark:bg-slate-950">
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                window.dispatchEvent(new Event("formaknot:open-command-palette"));
              }}
              className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-700 transition-colors duration-200 hover:bg-slate-100 sm:hidden dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              {locale === "id" ? "Pencarian cepat" : "Quick search"}
            </button>
            {navLinks.map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors duration-200 ${
                    active
                      ? "bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300"
                      : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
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
              className={`mt-1 flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-3 text-xs font-semibold ${
                strictBrowserOnly
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                  : "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              }`}
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              {strictBrowserOnly ? t.privacyStrictOn : t.privacyStrictOff}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}

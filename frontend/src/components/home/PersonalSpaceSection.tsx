"use client";

import Link from "next/link";
import { ArrowRight, BellRing, KeyRound, Lock } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";

/** "Ruang Pribadi" — non-file apps (Vault; Reminders to follow). Not part of TOOLS_REGISTRY on purpose. */
export function PersonalSpaceSection() {
  const { locale } = useAppPrefs();
  const id = locale === "id";
  return (
    <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8" aria-labelledby="personal-space-title">
      <h2 id="personal-space-title" className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
        {id ? "Ruang Pribadi" : "Personal Space"}
      </h2>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
        {id
          ? "Simpan kredensial dan API key langsung di perangkatmu — terenkripsi, tanpa akun, tanpa server."
          : "Keep credentials and API keys on your own device — encrypted, no account, no server."}
      </p>
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Link
          href="/vault"
          className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors duration-200 hover:border-blue-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-400"
        >
          <div className="flex items-start justify-between gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
              <Lock className="h-3 w-3" aria-hidden="true" />
              {id ? "Lokal · Terenkripsi" : "Local · Encrypted"}
            </span>
          </div>
          <div className="mt-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">{id ? "Brankas" : "Vault"}</h3>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {id
                ? "Password, kode 2FA, API key dengan pengingat rotasi, dan catatan aman. Windows & Android."
                : "Passwords, 2FA codes, API keys with rotation tracking, and secure notes. Windows & Android."}
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-blue-700 group-hover:underline dark:text-blue-400">
            {id ? "Buka Brankas" : "Open Vault"}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </span>
        </Link>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event("formaknot:open-reminders"))}
          className="group flex cursor-pointer flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors duration-200 hover:border-amber-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-amber-400"
        >
          <div className="flex items-start justify-between gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
              <BellRing className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
              <Lock className="h-3 w-3" aria-hidden="true" />
              {id ? "Lokal" : "Local"}
            </span>
          </div>
          <div className="mt-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">{id ? "Pengingat" : "Reminders"}</h3>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {id
                ? "Pengingat yang tenang: titik di lonceng, jam tenang, tunda cerdas. Tanpa akun, tanpa server."
                : "Calm reminders: a dot on the bell, quiet hours, smart snooze. No account, no server."}
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-blue-700 group-hover:underline dark:text-blue-400">
            {id ? "Buka Pengingat" : "Open Reminders"}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </span>
        </button>
      </div>
    </section>
  );
}

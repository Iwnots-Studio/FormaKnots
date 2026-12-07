"use client";

import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";

export function Footer() {
  const { t, locale } = useAppPrefs();

  return (
    <footer className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          <div className="md:col-span-2">
            <p className="text-base font-bold text-slate-900 dark:text-slate-50">
              Forma<span className="text-blue-600 dark:text-blue-400">Knot</span>{" "}
              <span className="ml-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                by IWNOTS
              </span>
            </p>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {t.brandTagline}
            </p>
            <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {t.footerTrust}
            </p>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-200">
              {locale === "id" ? "Tool Populer" : "Popular Tools"}
            </h2>
            <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-400">
              <li>
                <Link href="/tools/compress-pdf" className="hover:text-blue-600 dark:hover:text-blue-400">
                  Compress PDF
                </Link>
              </li>
              <li>
                <Link href="/tools/target-size-pdf" className="hover:text-blue-600 dark:hover:text-blue-400">
                  Target-Size PDF
                </Link>
              </li>
              <li>
                <Link href="/tools/compress-image" className="hover:text-blue-600 dark:hover:text-blue-400">
                  Compress Image
                </Link>
              </li>
              <li>
                <Link href="/tools/compress-video" className="hover:text-blue-600 dark:hover:text-blue-400">
                  Compress Video
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-200">
              {locale === "id" ? "Platform" : "Platform"}
            </h2>
            <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-400">
              <li>
                <Link href="/studio" className="hover:text-blue-600 dark:hover:text-blue-400">
                  {t.navStudio}
                </Link>
              </li>
              <li>
                <Link href="/pipeline" className="hover:text-blue-600 dark:hover:text-blue-400">
                  {t.navPipeline}
                </Link>
              </li>
              <li>
                <Link href="/compare/formaknot-vs-smallpdf" className="hover:text-blue-600 dark:hover:text-blue-400">
                  FormaKnot vs Smallpdf
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-blue-600 dark:hover:text-blue-400">
                  {t.navPrivacy}
                </Link>
              </li>
              <li>
                <Link href="/updates" className="hover:text-blue-600 dark:hover:text-blue-400">
                  {t.navUpdates}
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 border-t border-slate-200 pt-6 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <p>
            FormaKnot by IWNOTS (Innovative Web and Network Oriented Technology Studio) — Hybrid Browser + Ephemeral FastAPI Worker Suite.
          </p>
        </div>
      </div>
    </footer>
  );
}

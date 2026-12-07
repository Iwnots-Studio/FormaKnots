"use client";

import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";

/** Privacy disclosure for the only outbound request the app makes by design (ADR-006). */
export function UpdateNetworkNote() {
  const { locale } = useAppPrefs();
  const id = locale === "id";
  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900" aria-labelledby="privacy-updates">
      <div className="flex items-start gap-3">
        <RefreshCw className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" aria-hidden="true" />
        <div>
          <h2 id="privacy-updates" className="text-base font-bold">
            {id ? "Pengecekan pembaruan: satu-satunya koneksi atas permintaan Anda" : "Update check: the one connection made on your request"}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            {id
              ? "Aplikasi Windows, macOS, Linux, dan Android hanya menghubungi GitHub (api.github.com) saat Anda menekan \"Cek pembaruan\" di halaman Pembaruan. Satu permintaan baca, tanpa cookie, tanpa ID, dan tanpa mengirim versi atau data Anda. Tidak ada pengecekan otomatis di latar belakang. Brankas, Sinkronisasi, dan Pengingat tidak pernah memakai koneksi ini."
              : "The Windows, macOS, Linux and Android apps contact GitHub (api.github.com) only when you press \"Check for updates\" on the Updates page. One read-only request, no cookies, no identifiers, and neither your version nor your data is sent. There is no automatic background check. Vault, Sync and Reminders never use this connection."}{" "}
            <Link href="/updates" className="font-semibold text-blue-700 underline dark:text-blue-400">
              {id ? "Buka halaman Pembaruan" : "Open the Updates page"}
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}

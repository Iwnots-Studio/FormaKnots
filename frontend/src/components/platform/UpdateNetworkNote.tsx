"use client";

import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";

/** Privacy disclosure for the only outbound requests the app makes by design (ADR-006, ADR-007). */
export function UpdateNetworkNote() {
  const { locale } = useAppPrefs();
  const id = locale === "id";
  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900" aria-labelledby="privacy-updates">
      <div className="flex items-start gap-3">
        <RefreshCw className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" aria-hidden="true" />
        <div>
          <h2 id="privacy-updates" className="text-base font-bold">
            {id ? "Pengecekan pembaruan: satu-satunya koneksi yang dibuat aplikasi sendiri" : "Update check: the one connection the app makes by itself"}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            {id
              ? "Aplikasi Windows, macOS, Linux, dan Android menghubungi GitHub (api.github.com) satu kali saat dibuka, paling sering sekali per 24 jam, dan saat Anda menekan \"Cek pembaruan\". Satu permintaan baca, tanpa cookie, tanpa ID, dan tanpa mengirim versi atau data Anda. Jika ada versi baru, aplikasi bertanya dulu; berkas pembaruan baru diunduh dari github.com setelah Anda menyetujui. Pengecekan saat dibuka dapat dimatikan di halaman Pembaruan. Versi web tidak pernah memeriksa. Brankas, Sinkronisasi, dan Pengingat tidak pernah memakai koneksi ini."
              : "The Windows, macOS, Linux and Android apps contact GitHub (api.github.com) once when opened, at most once per 24 hours, and when you press \"Check for updates\". One read-only request, no cookies, no identifiers, and neither your version nor your data is sent. If a newer version exists the app asks first; the update file is downloaded from github.com only after you agree. The launch-time check can be turned off on the Updates page. The web version never checks. Vault, Sync and Reminders never use this connection."}{" "}
            <Link href="/updates" className="font-semibold text-blue-700 underline dark:text-blue-400">
              {id ? "Buka halaman Pembaruan" : "Open the Updates page"}
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}

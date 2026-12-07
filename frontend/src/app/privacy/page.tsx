import type { Metadata } from "next";
import { ShieldCheck, Server, Trash2 } from "lucide-react";
import { WorkerConnectionCard } from "@/components/platform/WorkerConnectionCard";
import { UpdateNetworkNote } from "@/components/platform/UpdateNetworkNote";

export const metadata: Metadata = {
  title: "Privacy Architecture & Zero-Upload Transparency",
  description:
    "How FormaKnot by IWNOTS splits browser-local WASM/Canvas execution from auto-deleted ephemeral worker tasks without accounts or tracking.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
        FormaKnot Privacy Shield Architecture
      </h1>
      <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-300">
        Every tool card in FormaKnot by IWNOTS explicitly discloses where your bytes are processed. No user accounts, tracking cookies, or persistent server file storage are used.
      </p>

      <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <ShieldCheck className="h-7 w-7 text-emerald-600" aria-hidden="true" />
          <h2 className="mt-3 text-base font-bold">100% Local Browser</h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Merge PDF, Split PDF, PDF Studio edits, Canvas image optimization, tabular CSV/JSON, and Browser-Only OCR run purely in client memory via pdf-lib, pdfjs-dist, and Canvas.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <Server className="h-7 w-7 text-blue-600" aria-hidden="true" />
          <h2 className="mt-3 text-base font-bold">Ephemeral Worker</h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            FFmpeg media encoding, Office conversion, PyMuPDF resampling, and server OCR isolate each request in a UUID temporary directory deleted in a context manager finally block.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <Trash2 className="h-7 w-7 text-orange-600" aria-hidden="true" />
          <h2 className="mt-3 text-base font-bold">EXIF & XMP Stripper</h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Inspect hidden camera, GPS, author, and container tags before sharing, then strip them permanently or purge worker temp directories on demand.
          </p>
        </div>
      </div>

      <WorkerConnectionCard />
      <UpdateNetworkNote />
    </div>
  );
}

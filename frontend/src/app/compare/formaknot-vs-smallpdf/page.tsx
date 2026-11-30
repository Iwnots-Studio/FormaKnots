import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { JsonLd } from "@/components/seo/JsonLd";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");

export const metadata: Metadata = {
  title: "FormaKnot vs Smallpdf — Feature, Privacy & Workflow Comparison",
  description:
    "Factual comparison between FormaKnot (by IWNOTS) and Smallpdf across pricing limits, browser-local privacy, exact target-size compression, video/audio tools, and pipelines.",
  alternates: { canonical: "/compare/formaknot-vs-smallpdf" },
};

const ROWS = [
  {
    feature: "Daily Free Task & Batch Limits",
    smallpdf: "Daily free limits; batch processing & Strong compression require Pro plan",
    formaknot: "Unlimited tasks, batch queues, and ZIP downloads with zero paywalls",
  },
  {
    feature: "Processing Location & Privacy",
    smallpdf: "Cloud upload to external servers (1-hour retention)",
    formaknot: "Hybrid: 100% browser-local WASM/Canvas mode + ephemeral self-hosted worker",
  },
  {
    feature: "Exact Target File Size Compression",
    smallpdf: "Preset tiers only (Basic / Strong); manual guessing for portal caps",
    formaknot: "Binary-search & 2-pass target KB/MB compression (e.g. < 500 KB, < 2 MB)",
  },
  {
    feature: "Multi-Step Chained Pipelines",
    smallpdf: "Separate tool pages requiring repeated upload & download steps",
    formaknot: "Visual Pipeline Builder chaining Images -> Merge -> Watermark -> Compress -> Protect",
  },
  {
    feature: "Audio, Video & Modern Web Images",
    smallpdf: "Focused on PDF, Office, and standard JPG/PNG/TIFF/GIF",
    formaknot: "PDF + Office + WebP/AVIF + MP4/WebM/GIF/MP3/FLAC/Opus via FFmpeg",
  },
  {
    feature: "Manual Parameter Customization",
    smallpdf: "Minimal options hidden behind Pro",
    formaknot: "Custom tab on every tool (DPI, CRF, quality, margins, watermark) + Saved Presets",
  },
];

export default function ComparePage() {
  const faqs = [
    {
      q: "Does FormaKnot require an account or credit card for batch compression?",
      a: "No. FormaKnot (by IWNOTS) has no login gate and supports unlimited multi-file batches with 1-click ZIP downloads.",
    },
    {
      q: "Can FormaKnot work completely offline from the backend?",
      a: "Yes. Enable Browser-Only Mode in the navbar to run PDF merging, splitting, studio stamping, image compression, and CSV/JSON conversion purely inside your browser.",
    },
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqs.map((f) => ({
            "@type": "Question",
            name: f.q,
            acceptedAnswer: { "@type": "Answer", text: f.a },
          })),
        }}
      />

      <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
        FormaKnot vs Smallpdf: Capabilities & Workflow Comparison
      </h1>
      <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
        Smallpdf pioneered frictionless web PDF tools. FormaKnot by IWNOTS preserves that clean drag-and-drop speed while adding browser-local privacy, exact target-size compression, multi-step pipelines, and audio/video support.
      </p>

      <div className="mt-8 overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
              <th className="p-4 font-bold">Capability</th>
              <th className="p-4 font-bold">Smallpdf.com</th>
              <th className="p-4 font-bold text-blue-600 dark:text-blue-400">FormaKnot (IWNOTS)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {ROWS.map((r) => (
              <tr key={r.feature}>
                <td className="p-4 font-semibold text-slate-900 dark:text-slate-100">{r.feature}</td>
                <td className="p-4 text-slate-600 dark:text-slate-400">{r.smallpdf}</td>
                <td className="p-4 font-medium text-slate-900 dark:text-slate-100">{r.formaknot}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/tools/target-size-pdf"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Try Target-Size PDF
          <ArrowRight className="h-4 w-4" />
        </Link>
        <Link
          href="/pipeline"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          Open Pipeline Builder
        </Link>
      </div>
      <p className="sr-only">Canonical reference: {SITE_URL}/compare/formaknot-vs-smallpdf</p>
    </div>
  );
}

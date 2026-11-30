import type { Metadata } from "next";
import { PdfStudioWorkspace } from "@/components/studio/PdfStudioWorkspace";
import { JsonLd } from "@/components/seo/JsonLd";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");

export const metadata: Metadata = {
  title: "Interactive PDF Studio — Reorder, eSign, Watermark & Redact",
  description:
    "Visually organize PDF pages, rotate, delete, place text & eSign signatures locally in browser, and permanently redact sensitive areas.",
  alternates: { canonical: "/studio" },
};

export default function StudioPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: "FormaKnot Interactive PDF Studio",
          applicationCategory: "UtilitiesApplication",
          url: `${SITE_URL}/studio`,
        }}
      />
      <PdfStudioWorkspace />
    </div>
  );
}

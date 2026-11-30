import type { Metadata } from "next";
import { PrintStudio } from "@/components/print/PrintStudio";
import { JsonLd } from "@/components/seo/JsonLd";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");

export const metadata: Metadata = {
  title: "Print Studio — PDF Imposition, Crop Marks, Bleed, Booklet & Fold Marks",
  description:
    "Impose PDFs for print in your browser: n-up auto layout, step & repeat, cut & stack, saddle-stitch booklets with creep, poster tiling, crop and registration marks, bleed, and fold/crease marks.",
  alternates: { canonical: "/print" },
};

export default function PrintPage() {
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: "FormaKnot Print Studio",
          applicationCategory: "DesignApplication",
          url: `${SITE_URL}/print`,
          featureList: [
            "N-up auto layout",
            "Step and repeat (gang-up)",
            "Cut and stack",
            "Saddle-stitch booklet with creep",
            "Poster tiling",
            "Crop, registration marks and colour bar",
            "Bleed generation (mirror / stretch)",
            "Fold and crease marks",
            "Combine and collate duplex scans",
            "Preflight",
          ],
        }}
      />
      <PrintStudio />
    </>
  );
}

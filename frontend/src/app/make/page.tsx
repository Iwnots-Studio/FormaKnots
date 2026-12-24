import type { Metadata } from "next";
import { IntentHub } from "@/components/home/IntentHub";

export const metadata: Metadata = {
  title: "Make Printables — ID Photos, Labels, Certificates, QR Codes & Calendars",
  description:
    "Create print-ready PDFs in your browser: passport and ID photo sheets, photo prints, labels and envelopes, mail-merged certificates and badges, QR and barcodes, graph paper, calendars and planners.",
  alternates: { canonical: "/make" },
};

export default function MakePage() {
  return (
    <IntentHub
      intentId="make"
      intro={{
        en: "Everyday things to print, made as sharp vector PDFs with cut marks where they help. Nothing is uploaded.",
        id: "Bahan cetak sehari-hari dalam PDF vektor yang tajam, lengkap dengan tanda potong bila perlu. Tidak ada yang diunggah.",
      }}
    />
  );
}

import type { Metadata } from "next";
import { IntentHub } from "@/components/home/IntentHub";

export const metadata: Metadata = {
  title: "Scan & Clean Up — Phone Photo to PDF, ID Card Copy, OCR",
  description:
    "Turn phone photos of documents into clean, straight PDF scans, copy ID cards front and back on one page, extract signatures and make scans searchable with OCR.",
  alternates: { canonical: "/scan" },
};

export default function ScanPage() {
  return (
    <IntentHub
      intentId="scan"
      intro={{
        en: "Point your phone at a page and get a clean, straight scan. Corners, shadows and colour are fixed on your device.",
        id: "Foto halaman dengan HP dan dapatkan hasil pindai yang lurus dan bersih. Sudut, bayangan dan warna dirapikan di perangkat Anda.",
      }}
    />
  );
}

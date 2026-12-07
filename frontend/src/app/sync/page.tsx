import type { Metadata } from "next";
import { SyncApp } from "@/components/sync/SyncApp";

export const metadata: Metadata = {
  title: "Sync | FormaKnot",
  robots: { index: false, follow: false },
};

export default function SyncPage() {
  return <SyncApp />;
}

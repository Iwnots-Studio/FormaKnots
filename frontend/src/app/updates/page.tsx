import type { Metadata } from "next";
import { UpdateApp } from "@/components/updates/UpdateApp";

export const metadata: Metadata = {
  title: "Updates | FormaKnot",
  robots: { index: false, follow: false },
};

export default function UpdatesPage() {
  return <UpdateApp />;
}

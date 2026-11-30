import type { Metadata } from "next";
import { PipelineBuilder } from "@/components/pipeline/PipelineBuilder";
import { JsonLd } from "@/components/seo/JsonLd";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");

export const metadata: Metadata = {
  title: "Workflow Pipeline Builder — Chain Convert, Compress & Protect",
  description:
    "Automate multi-step file workflows in 1 click: compile images to PDF, add watermarks, compress under target KB/MB, strip metadata, and encrypt.",
  alternates: { canonical: "/pipeline" },
};

export default function PipelinePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: "FormaKnot Workflow Pipeline Builder",
          applicationCategory: "UtilitiesApplication",
          url: `${SITE_URL}/pipeline`,
        }}
      />
      <PipelineBuilder />
    </div>
  );
}

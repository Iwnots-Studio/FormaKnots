import Link from "next/link";
import { ArrowRight, Cpu, Eye, ShieldCheck, Workflow } from "lucide-react";
import { HeroSmartDropzone } from "@/components/home/HeroSmartDropzone";
import { ToolCategoryGrid } from "@/components/home/ToolCategoryGrid";
import { IntentBoard } from "@/components/home/IntentBoard";
import { AllToolsHeading } from "@/components/home/AllToolsHeading";
import { PersonalSpaceSection } from "@/components/home/PersonalSpaceSection";
import { TodayStrip } from "@/components/reminders/TodayStrip";
import { JsonLd } from "@/components/seo/JsonLd";
import { TOOLS_REGISTRY } from "@/lib/tools/registry";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export default function HomePage() {
  const highlights = [
    {
      icon: Cpu,
      title: "Target File Size Guarantee",
      desc: "Set strict caps like < 500 KB or < 2 MB for portals—binary search & 2-pass encoding handle the math automatically.",
    },
    {
      icon: Workflow,
      title: "1-Click Pipeline Builder",
      desc: "Chain Images -> Merge PDF -> Watermark -> Compress -> Protect in a single run without download-upload loops.",
    },
    {
      icon: ShieldCheck,
      title: "Browser-First Privacy Shield",
      desc: "Sensitive PDF and image tasks execute 100% locally in WebAssembly/Canvas with built-in EXIF/XMP metadata stripping.",
    },
    {
      icon: Eye,
      title: "Before & After Inspector",
      desc: "Visually compare split-view output quality, exact MB/% savings, and metadata diffs across unlimited batch ZIP exports.",
    },
  ];

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "FormaKnot",
    applicationCategory: "UtilitiesApplication",
    operatingSystem: "Web",
    url: SITE_URL,
    creator: {
      "@type": "Organization",
      name: "IWNOTS (Innovative Web and Network Oriented Technology Studio)",
    },
    description:
      "Universal document, image, video, and audio converter, target-size compressor, interactive PDF studio, and pipeline builder by IWNOTS.",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    featureList: TOOLS_REGISTRY.map((t) => t.title.en),
  };

  return (
    <>
      <JsonLd data={jsonLd} />
      <TodayStrip />
      <HeroSmartDropzone />
      <IntentBoard />
      <div id="all-tools" className="border-t border-line">
        <h2 className="mx-auto max-w-[1400px] px-4 pt-8 text-[20px] font-bold tracking-[-0.01em] text-fg sm:px-6 lg:px-8">
          <AllToolsHeading />
        </h2>
        <ToolCategoryGrid />
      </div>
      <PersonalSpaceSection />

      {/* Differentiators (kept for SEO), compact strip */}
      <section className="border-t border-line bg-surface">
        <div className="mx-auto grid max-w-[1400px] gap-px overflow-hidden px-4 py-8 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8">
          {highlights.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="p-4">
                <Icon className="h-4 w-4 text-accent" aria-hidden="true" />
                <h2 className="mt-2.5 text-[13px] font-semibold text-fg">{item.title}</h2>
                <p className="mt-1 text-[12.5px] leading-relaxed text-fg-muted">{item.desc}</p>
              </div>
            );
          })}
        </div>
        <div className="mx-auto max-w-[1400px] px-4 pb-8 sm:px-6 lg:px-8">
          <Link href="/compare/formaknot-vs-smallpdf" className="inline-flex items-center gap-1.5 text-[12.5px] text-fg-muted hover:text-fg">
            Engineered Beyond Smallpdf — read the full comparison
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </>
  );
}

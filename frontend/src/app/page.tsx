import Link from "next/link";
import { ArrowRight, CheckCircle2, Cpu, Eye, ShieldCheck, Workflow } from "lucide-react";
import { HeroSmartDropzone } from "@/components/home/HeroSmartDropzone";
import { ToolCategoryGrid } from "@/components/home/ToolCategoryGrid";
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
      <ToolCategoryGrid />
      <PersonalSpaceSection />

      {/* Differentiator Highlights Section (SEO & GEO Structured Summary) */}
      <section className="border-t border-slate-200 bg-white py-14 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                Engineered Beyond Smallpdf
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
                Built around transparent execution, full custom parameter control, and zero daily paywalls.
              </p>
            </div>
            <Link
              href="/compare/formaknot-vs-smallpdf"
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-4 text-sm font-semibold text-slate-800 transition-colors duration-200 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              Read Full Comparison
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {highlights.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-blue-600 text-white">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-slate-50">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="mt-10 rounded-xl border border-slate-200 bg-slate-50 p-6 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
              Custom Controls & Saved Presets on Every Tool
            </h3>
            <ul className="mt-3 grid grid-cols-1 gap-2.5 text-sm text-slate-600 sm:grid-cols-2 lg:grid-cols-3 dark:text-slate-300">
              {[
                "Exact Target KB / MB compression cap",
                "Custom DPI (48-300), Quality (1-100) & Grayscale",
                "Video CRF, Bitrate, Resolution, FPS & Trim",
                "Custom PDF Paper Size, Margins & Orientation",
                "Custom Watermark Angle, Opacity & Tiling",
                "Save & reuse your own Custom Presets locally",
              ].map((bullet) => (
                <li key={bullet} className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}

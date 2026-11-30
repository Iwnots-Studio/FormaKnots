import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { TOOLS_REGISTRY, getToolBySlug } from "@/lib/tools/registry";
import { getSeoGuideForTool } from "@/lib/tools/seoContent";
import { JsonLd } from "@/components/seo/JsonLd";
import { ToolSeoContent } from "@/components/seo/ToolSeoContent";
import { ToolWorkspace } from "@/components/workspace/ToolWorkspace";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");

export function generateStaticParams() {
  return TOOLS_REGISTRY.filter((t) => !t.routeOverride).map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const tool = getToolBySlug(slug);
  if (!tool) return { title: "Tool Not Found" };

  return {
    title: `${tool.title.en} Free & Private`,
    description: `${tool.shortDesc.en} Zero daily limits, custom presets, and transparent privacy.`,
    alternates: {
      canonical: `/tools/${tool.slug}`,
    },
    openGraph: {
      title: `${tool.title.en} | FormaKnot`,
      description: tool.shortDesc.en,
      url: `${SITE_URL}/tools/${tool.slug}`,
    },
  };
}

export default async function ToolDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const tool = getToolBySlug(slug);
  if (!tool) notFound();
  if (tool.routeOverride) redirect(tool.routeOverride);

  const guide = getSeoGuideForTool(tool);
  const appSchema = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: `FormaKnot ${tool.title.en}`,
    applicationCategory: "UtilitiesApplication",
    operatingSystem: "Web",
    url: `${SITE_URL}/tools/${tool.slug}`,
    description: tool.shortDesc.en,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  };
  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      {
        "@type": "ListItem",
        position: 2,
        name: tool.title.en,
        item: `${SITE_URL}/tools/${tool.slug}`,
      },
    ],
  };
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: guide.faqs.map((f) => ({
      "@type": "Question",
      name: f.questionEn,
      acceptedAnswer: { "@type": "Answer", text: f.answerEn },
    })),
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <JsonLd data={appSchema} />
      <JsonLd data={breadcrumbSchema} />
      <JsonLd data={faqSchema} />

      <nav aria-label="Breadcrumb" className="mb-5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-blue-600 dark:hover:text-blue-400">
          FormaKnot
        </Link>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="font-semibold text-slate-800 dark:text-slate-200">{tool.title.en}</span>
      </nav>

      <ToolWorkspace tool={tool} />
      <ToolSeoContent tool={tool} />
    </div>
  );
}

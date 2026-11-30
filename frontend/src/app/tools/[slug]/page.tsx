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
    <div>
      <JsonLd data={appSchema} />
      <JsonLd data={breadcrumbSchema} />
      <JsonLd data={faqSchema} />

      <nav aria-label="Breadcrumb" className="flex h-8 items-center gap-1.5 border-b border-line bg-canvas px-4 font-mono text-[11px] text-fg-subtle sm:px-5">
        <Link href="/" className="hover:text-fg">
          FormaKnot
        </Link>
        <ChevronRight className="h-3 w-3" aria-hidden="true" />
        <span className="text-fg-muted">{tool.title.en}</span>
      </nav>

      <ToolWorkspace tool={tool} />
      <div className="mx-auto max-w-6xl px-4 pb-10 sm:px-6 lg:px-8">
        <ToolSeoContent tool={tool} />
      </div>
    </div>
  );
}

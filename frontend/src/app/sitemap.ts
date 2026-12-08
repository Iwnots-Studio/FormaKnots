import type { MetadataRoute } from "next";
import { TOOLS_REGISTRY } from "@/lib/tools/registry";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/`, lastModified: now, changeFrequency: "weekly", priority: 1.0 },
    { url: `${baseUrl}/studio`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    { url: `${baseUrl}/pipeline`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    { url: `${baseUrl}/print`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    { url: `${baseUrl}/make`, lastModified: now, changeFrequency: "weekly", priority: 0.85 },
    { url: `${baseUrl}/scan`, lastModified: now, changeFrequency: "weekly", priority: 0.85 },
    {
      url: `${baseUrl}/compare/formaknot-vs-smallpdf`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.85,
    },
    { url: `${baseUrl}/privacy`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
  ];

  const toolRoutes: MetadataRoute.Sitemap = TOOLS_REGISTRY.filter((t) => !t.routeOverride).map(
    (tool) => ({
      url: `${baseUrl}/tools/${tool.slug}`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.85,
    })
  );

  return [...staticRoutes, ...toolRoutes];
}

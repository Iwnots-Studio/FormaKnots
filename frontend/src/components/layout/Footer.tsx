"use client";

import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";

export function Footer() {
  const { t, locale } = useAppPrefs();
  const links = [
    { href: "/tools/compress-pdf", label: "Compress PDF" },
    { href: "/tools/target-size-pdf", label: "Target-Size PDF" },
    { href: "/print", label: locale === "id" ? "Studio Cetak" : "Print Studio" },
    { href: "/studio", label: t.navStudio },
    { href: "/pipeline", label: t.navPipeline },
    { href: "/compare/formaknot-vs-smallpdf", label: "FormaKnot vs Smallpdf" },
    { href: "/privacy", label: t.navPrivacy },
    { href: "/updates", label: t.navUpdates },
  ];

  return (
    <footer className="border-t border-line bg-canvas">
      <div className="flex flex-col gap-3 px-4 py-4 text-[12px] text-fg-subtle sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold text-fg-muted">FormaKnot</span>
          <span className="font-mono text-[10.5px]">by IWNOTS</span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-ok" aria-hidden="true" />
            {t.footerTrust}
          </span>
        </p>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-4 gap-y-1">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="hover:text-fg">
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}

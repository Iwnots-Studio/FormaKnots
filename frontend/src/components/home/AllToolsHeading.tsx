"use client";

import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { TOOLS_REGISTRY } from "@/lib/tools/registry";

export function AllToolsHeading() {
  const { locale } = useAppPrefs();
  return (
    <>
      {locale === "id" ? "Semua alat" : "All tools"}{" "}
      <span className="font-mono text-[14px] font-medium text-fg-subtle">{TOOLS_REGISTRY.length}</span>
    </>
  );
}

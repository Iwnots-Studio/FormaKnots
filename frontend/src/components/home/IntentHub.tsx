"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { getIntent, hrefForTool, toolsForIntent, type IntentId } from "@/lib/tools/intents";
import { ToolIcon } from "@/components/tools/ToolIcon";

/** Hub page for one intent (Make, Scan): its tools as a readable list with what each is for. */
export function IntentHub({ intentId, intro }: { intentId: IntentId; intro: { en: string; id: string } }) {
  const { locale, strictBrowserOnly } = useAppPrefs();
  const intent = getIntent(intentId);
  const tools = toolsForIntent(intent, (t) => !(strictBrowserOnly && t.executionMode === "server"));

  return (
    <div className="mx-auto max-w-[1000px] px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
      <div className="flex items-start gap-4">
        <span
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"
          style={{ background: `var(--tint-${intent.id}-bg)`, color: `var(--tint-${intent.id}-fg)` }}
        >
          <ToolIcon name={intent.icon} className="h-6 w-6" />
        </span>
        <div>
          <h1 className="text-[28px] font-bold leading-tight tracking-[-0.02em] text-fg sm:text-[32px]">{intent.label[locale]}</h1>
          <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-fg-muted">{intro[locale]}</p>
        </div>
      </div>

      <ul className="mt-8 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {tools.map((tool) => (
          <li key={tool.slug}>
            <Link href={hrefForTool(tool)} className="group flex items-center gap-4 px-4 py-4 transition-colors hover:bg-surface-2 sm:px-5">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                style={{ background: `var(--tint-${intent.id}-bg)`, color: `var(--tint-${intent.id}-fg)` }}
              >
                <ToolIcon name={tool.iconName} className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-fg">{tool.title[locale]}</span>
                <span className="block text-[13.5px] leading-snug text-fg-muted">{tool.shortDesc[locale]}</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

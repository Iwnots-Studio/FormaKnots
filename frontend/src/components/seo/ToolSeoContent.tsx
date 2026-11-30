import Link from "next/link";
import { getToolBySlug, type ToolDefinition } from "@/lib/tools/registry";
import { getSeoGuideForTool } from "@/lib/tools/seoContent";

export function ToolSeoContent({ tool }: { tool: ToolDefinition }) {
  const guide = getSeoGuideForTool(tool);
  const related = tool.relatedSlugs
    .map((s) => getToolBySlug(s))
    .filter((t): t is ToolDefinition => Boolean(t));

  return (
    <section className="mt-12 space-y-8 border-t border-slate-200 pt-10 dark:border-slate-800">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">
            How to Use {tool.title.en}
          </h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {guide.howToStepsEn.map((step, idx) => (
              <li key={idx}>{step}</li>
            ))}
          </ol>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">
            Specifications & Privacy Architecture
          </h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {guide.parameterNotesEn.map((note, idx) => (
              <li key={idx}>{note}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* Visible FAQ aligned with FAQPage JSON-LD */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">
          Frequently Asked Questions
        </h2>
        <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
          {guide.faqs.map((faq, idx) => (
            <div key={idx} className="py-4 first:pt-0 last:pb-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {faq.questionEn}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {faq.answerEn}
              </p>
            </div>
          ))}
        </div>
      </div>

      {related.length > 0 && (
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
            Related FormaKnot Tools
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {related.map((rel) => (
              <Link
                key={rel.slug}
                href={rel.routeOverride || `/tools/${rel.slug}`}
                className="rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-blue-500 dark:border-slate-800 dark:bg-slate-900"
              >
                <p className="text-sm font-bold text-slate-900 dark:text-slate-50">
                  {rel.title.en}
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  {rel.shortDesc.en}
                </p>
              </Link>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

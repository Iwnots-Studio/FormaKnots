import { Check } from "lucide-react";

/** ① Add files → ② Adjust → ③ Save: where you are in the task, at a glance. */
export function StepTrail({ step, locale }: { step: 1 | 2 | 3; locale: "en" | "id" }) {
  const labels =
    locale === "id" ? ["Tambah file", "Atur", "Simpan hasil"] : ["Add files", "Adjust", "Save result"];
  return (
    <ol className="flex items-center gap-1.5 text-[13px]" aria-label={locale === "id" ? "Langkah" : "Steps"}>
      {labels.map((label, i) => {
        const n = (i + 1) as 1 | 2 | 3;
        const done = n < step;
        const current = n === step;
        return (
          <li key={label} className="flex items-center gap-1.5" aria-current={current ? "step" : undefined}>
            {i > 0 && <span className={`h-px w-4 sm:w-6 ${done || current ? "bg-accent/50" : "bg-line-strong"}`} aria-hidden="true" />}
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold ${
                done ? "bg-accent text-accent-fg" : current ? "border-2 border-accent text-accent" : "border border-line-strong text-fg-subtle"
              }`}
            >
              {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : n}
            </span>
            <span className={`hidden whitespace-nowrap sm:inline ${current ? "font-semibold text-fg" : "text-fg-muted"}`}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

"use client";

import { Loader2, Sparkles } from "lucide-react";
import { Button, Kbd } from "@/components/ui/Button";

/** Centre pane for tools that make a file from settings alone (no upload). */
export function GeneratorReady({ locale, processing, onRun }: { locale: "en" | "id"; processing: boolean; onRun: () => void }) {
  return (
    <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-4 rounded-xl border border-line bg-surface px-6 py-10 text-center">
      <Sparkles className="h-7 w-7 text-accent" aria-hidden="true" />
      <div className="max-w-sm space-y-1.5">
        <p className="text-[15px] font-semibold text-fg">{locale === "id" ? "Tidak perlu unggah file" : "Nothing to upload"}</p>
        <p className="text-[13.5px] text-fg-muted">
          {locale === "id"
            ? "Atur isinya di panel Pengaturan, lalu buat file siap cetak."
            : "Set it up in the Settings panel, then make a print-ready file."}
        </p>
      </div>
      <Button
        variant="primary"
        onClick={onRun}
        disabled={processing}
        icon={processing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : undefined}
        className="min-h-[44px] px-6"
      >
        {processing ? (locale === "id" ? "Membuat…" : "Making…") : locale === "id" ? "Buat file" : "Make the file"}
      </Button>
      <span className="flex items-center gap-1 text-[12px] text-fg-subtle">
        <Kbd>Ctrl ↵</Kbd> {locale === "id" ? "juga bisa" : "works too"}
      </span>
    </div>
  );
}

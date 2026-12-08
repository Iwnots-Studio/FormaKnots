"use client";

import { useId, useRef } from "react";
import { FilePlus2, X } from "lucide-react";
import { FieldLabel, NumberField, Segmented, Select, Toggle } from "@/components/ui/Field";
import type { KitField, KitParams, KitTool, Position9 } from "@/lib/kit/types";

const POSITIONS: Position9[] = ["tl", "tc", "tr", "ml", "mc", "mr", "bl", "bc", "br"];
const POS_NAMES: Record<Position9, { en: string; id: string }> = {
  tl: { en: "Top left", id: "Kiri atas" },
  tc: { en: "Top centre", id: "Tengah atas" },
  tr: { en: "Top right", id: "Kanan atas" },
  ml: { en: "Middle left", id: "Kiri tengah" },
  mc: { en: "Centre", id: "Tengah" },
  mr: { en: "Middle right", id: "Kanan tengah" },
  bl: { en: "Bottom left", id: "Kiri bawah" },
  bc: { en: "Bottom centre", id: "Tengah bawah" },
  br: { en: "Bottom right", id: "Kanan bawah" },
};

const inputClass =
  "w-full rounded-lg border border-line bg-surface-2 px-2.5 text-[13.5px] text-fg placeholder:text-fg-subtle hover:border-line-strong focus:border-accent focus:outline-none";

function FileField({ field, value, onChange, locale }: { field: Extract<KitField, { kind: "file" }>; value: unknown; onChange: (f: File | null) => void; locale: "en" | "id" }) {
  const ref = useRef<HTMLInputElement>(null);
  const file = value instanceof File ? value : null;
  return (
    <div>
      <FieldLabel>{field.label[locale]}</FieldLabel>
      <input ref={ref} type="file" accept={field.accept} className="sr-only" aria-label={field.label[locale]} onChange={(e) => onChange(e.target.files?.[0] ?? null)} />
      {file ? (
        <div className="flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-2.5 py-2">
          <span className="min-w-0 flex-1 truncate text-[13px] text-fg" title={file.name}>
            {file.name}
          </span>
          <button
            type="button"
            onClick={() => {
              onChange(null);
              if (ref.current) ref.current.value = "";
            }}
            aria-label={locale === "id" ? "Hapus file" : "Remove file"}
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-fg-subtle hover:bg-surface-3 hover:text-danger"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => ref.current?.click()}
          className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-line-strong text-[13px] font-medium text-fg-muted hover:border-accent hover:text-fg"
        >
          <FilePlus2 className="h-4 w-4" aria-hidden="true" />
          {locale === "id" ? "Pilih file" : "Choose file"}
        </button>
      )}
    </div>
  );
}

/** Renders a kit tool's declared fields; Advanced fields appear only in Advanced mode. */
export function KitInspector({
  kit,
  params,
  onChange,
  advanced,
  locale,
}: {
  kit: KitTool;
  params: KitParams;
  onChange: (key: string, value: unknown) => void;
  advanced: boolean;
  locale: "en" | "id";
}) {
  const uid = useId();
  const visible = kit.fields.filter((f) => (advanced || !f.advanced) && (!f.when || f.when(params)));
  const hidden = kit.fields.filter((f) => f.advanced && !advanced && (!f.when || f.when(params))).length;

  return (
    <div className="space-y-4" data-kit={kit.slug}>
      {visible.map((f) => {
        const id = `${uid}-${f.key}`;
        const label = f.label[locale];
        const hint = f.hint ? <p className="mt-1 text-[12px] text-fg-subtle">{f.hint[locale]}</p> : null;
        switch (f.kind) {
          case "number":
            return (
              <div key={f.key}>
                <NumberField
                  id={id}
                  label={label}
                  value={Number(params[f.key] ?? f.default)}
                  unit={f.unit}
                  min={f.min}
                  max={f.max}
                  step={f.step ?? 1}
                  decimals={f.decimals ?? 2}
                  onChange={(v) => onChange(f.key, v)}
                />
                {hint}
              </div>
            );
          case "select":
            return (
              <div key={f.key}>
                <Select id={id} label={label} value={String(params[f.key] ?? f.default)} onChange={(e) => onChange(f.key, e.target.value)}>
                  {f.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label[locale]}
                    </option>
                  ))}
                </Select>
                {hint}
              </div>
            );
          case "segmented":
            return (
              <div key={f.key}>
                <Segmented
                  label={label}
                  size="md"
                  value={String(params[f.key] ?? f.default)}
                  onChange={(v) => onChange(f.key, v)}
                  options={f.options.map((o) => ({ value: o.value, label: o.label[locale] }))}
                />
                {hint}
              </div>
            );
          case "toggle":
            return <Toggle key={f.key} label={label} hint={f.hint?.[locale]} checked={params[f.key] === true} onChange={(v) => onChange(f.key, v)} />;
          case "text":
            return (
              <div key={f.key}>
                <FieldLabel htmlFor={id}>{label}</FieldLabel>
                <input id={id} className={`${inputClass} h-10`} value={String(params[f.key] ?? "")} placeholder={f.placeholder} onChange={(e) => onChange(f.key, e.target.value)} />
                {hint}
              </div>
            );
          case "textarea":
            return (
              <div key={f.key}>
                <FieldLabel htmlFor={id}>{label}</FieldLabel>
                <textarea
                  id={id}
                  rows={f.rows ?? 4}
                  className={`${inputClass} resize-y py-2 font-mono text-[13px] leading-relaxed`}
                  value={String(params[f.key] ?? "")}
                  placeholder={f.placeholder}
                  onChange={(e) => onChange(f.key, e.target.value)}
                />
                {hint}
              </div>
            );
          case "color":
            return (
              <div key={f.key} className="flex items-center justify-between gap-3">
                <FieldLabel htmlFor={id}>{label}</FieldLabel>
                <span className="flex items-center gap-2">
                  <span className="font-mono text-[12px] text-fg-subtle">{String(params[f.key] ?? f.default)}</span>
                  <input id={id} type="color" className="h-9 w-12 cursor-pointer rounded-lg border border-line bg-surface p-1" value={String(params[f.key] ?? f.default)} onChange={(e) => onChange(f.key, e.target.value)} />
                </span>
              </div>
            );
          case "position":
            return (
              <div key={f.key}>
                <FieldLabel>{label}</FieldLabel>
                <div role="radiogroup" aria-label={label} className="grid w-32 grid-cols-3 gap-1 rounded-lg border border-line bg-surface-2 p-1.5">
                  {POSITIONS.map((pos) => {
                    const on = (params[f.key] ?? f.default) === pos;
                    return (
                      <button
                        key={pos}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        aria-label={POS_NAMES[pos][locale]}
                        title={POS_NAMES[pos][locale]}
                        onClick={() => onChange(f.key, pos)}
                        className={`h-8 cursor-pointer rounded-md transition-colors ${on ? "bg-accent" : "bg-surface hover:bg-surface-3"}`}
                      />
                    );
                  })}
                </div>
              </div>
            );
          case "file":
            return <FileField key={f.key} field={f} value={params[f.key]} onChange={(v) => onChange(f.key, v)} locale={locale} />;
        }
      })}
      {hidden > 0 && (
        <p className="text-[12.5px] text-fg-subtle">
          {locale === "id" ? `${hidden} pengaturan lagi di tab Lanjutan.` : `${hidden} more settings under Advanced.`}
        </p>
      )}
    </div>
  );
}

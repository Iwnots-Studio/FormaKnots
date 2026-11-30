"use client";

import { useEffect, useId, useRef, useState, type ReactNode, type SelectHTMLAttributes } from "react";
import { fmt, parseLength, type Unit } from "@/lib/print/units";

const FIELD =
  "h-8 w-full min-w-0 rounded-md border border-line bg-surface-2 px-2 text-[12.5px] text-fg transition-colors hover:border-line-strong focus:border-accent focus:outline-none";

export function FieldLabel({ children, htmlFor, hint }: { children: ReactNode; htmlFor?: string; hint?: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 flex items-baseline justify-between gap-2 text-[11px] font-medium text-fg-muted">
      <span>{children}</span>
      {hint && <span className="font-mono text-[10.5px] text-fg-subtle">{hint}</span>}
    </label>
  );
}

/**
 * Designer-grade numeric field: unit suffix, arrow-key nudging (Shift ×10, Alt ×0.1),
 * drag-scrub on the label, and arithmetic entry ("210/3", "3mm + 1").
 */
export function NumberField({
  label,
  value,
  onChange,
  unit,
  min,
  max,
  step = 1,
  decimals = 2,
  id,
  className = "",
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  unit?: Unit | "%" | "°" | "×" | string;
  min?: number;
  max?: number;
  step?: number;
  decimals?: number;
  id?: string;
  className?: string;
}) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const [draft, setDraft] = useState(fmt(value, decimals));
  const [editing, setEditing] = useState(false);
  const drag = useRef<{ x: number; v: number } | null>(null);

  useEffect(() => {
    if (!editing) setDraft(fmt(value, decimals));
  }, [value, decimals, editing]);

  const clamp = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
  const commit = (v: number) => onChange(Number(clamp(v).toFixed(decimals)));

  const commitDraft = () => {
    setEditing(false);
    const lengthUnit = unit === "mm" || unit === "pt" || unit === "in" || unit === "cm" ? unit : "pt";
    const parsed = parseLength(draft, lengthUnit);
    if (parsed === null) setDraft(fmt(value, decimals));
    else commit(parsed);
  };

  return (
    <div className={`min-w-0 ${className}`}>
      <label
        htmlFor={fieldId}
        title="Drag to scrub"
        className="mb-1 block cursor-ew-resize select-none truncate text-[11px] font-medium text-fg-muted"
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, v: value };
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const dx = e.clientX - drag.current.x;
          commit(drag.current.v + Math.round(dx / 2) * step * (e.shiftKey ? 10 : e.altKey ? 0.1 : 1));
        }}
        onPointerUp={() => (drag.current = null)}
      >
        {label}
      </label>
      <div className="relative">
        <input
          id={fieldId}
          inputMode="decimal"
          className={`${FIELD} font-mono ${unit ? "pr-8" : ""}`}
          value={draft}
          onFocus={() => setEditing(true)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              const k = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
              const next = clamp(value + (e.key === "ArrowUp" ? 1 : -1) * step * k);
              commit(next);
              setDraft(fmt(next, decimals));
            }
          }}
        />
        {unit && (
          <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center font-mono text-[10.5px] text-fg-subtle">
            {unit}
          </span>
        )}
      </div>
    </div>
  );
}

export function Select({
  label,
  className = "",
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) {
  const autoId = useId();
  const id = rest.id ?? autoId;
  return (
    <div className={`min-w-0 ${className}`}>
      {label && <FieldLabel htmlFor={id}>{label}</FieldLabel>}
      <select id={id} className={`${FIELD} cursor-pointer pr-6`} {...rest}>
        {children}
      </select>
    </div>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
}) {
  return (
    <label className="flex min-h-8 cursor-pointer items-center justify-between gap-3 text-[12.5px] text-fg">
      <span className="min-w-0">
        {label}
        {hint && <span className="block text-[11px] text-fg-subtle">{hint}</span>}
      </span>
      <span className="relative inline-flex shrink-0">
        <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="h-[18px] w-8 rounded-full border border-line-strong bg-surface-3 transition-colors peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent" />
        <span className="absolute left-[3px] top-[3px] h-3 w-3 rounded-full bg-fg-muted transition-transform peer-checked:translate-x-[14px] peer-checked:bg-white" />
      </span>
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size = "sm",
}: {
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
  label?: string;
  size?: "sm" | "md";
}) {
  return (
    <div className="min-w-0">
      {label && <FieldLabel>{label}</FieldLabel>}
      <div role="radiogroup" aria-label={label} className="flex rounded-md border border-line bg-surface-2 p-0.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={`flex flex-1 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-[4px] px-2 font-medium transition-colors ${
              size === "sm" ? "h-7 text-[11.5px]" : "h-8 text-[12.5px]"
            } ${value === o.value ? "bg-surface-3 text-fg shadow-[0_0_0_1px_var(--line-strong)]" : "text-fg-muted hover:text-fg"}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function InspectorSection({
  title,
  children,
  defaultOpen = true,
  aside,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
  aside?: ReactNode;
}) {
  return (
    <details open={defaultOpen} className="group border-b border-line">
      <summary className="flex h-9 cursor-pointer list-none items-center justify-between gap-2 px-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-muted hover:text-fg [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-1.5">
          <svg viewBox="0 0 8 8" className="h-2 w-2 transition-transform group-open:rotate-90" aria-hidden="true">
            <path d="M2 1l4 3-4 3z" fill="currentColor" />
          </svg>
          {title}
        </span>
        {aside}
      </summary>
      <div className="space-y-3 px-3 pb-3.5">{children}</div>
    </details>
  );
}

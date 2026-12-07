"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";

export interface NavMenuGroup {
  label: string;
  items: { href: string; label: string; icon: ReactNode; hint?: string }[];
}

/** Small disclosure menu for the top bar: click or Enter opens, Escape or outside click closes. */
export function NavMenu({ label, icon, groups, active }: { label: string; icon?: ReactNode; groups: NavMenuGroup[]; active?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-[14px] font-medium transition-colors ${
          active || open ? "bg-surface-3 text-fg" : "text-fg-muted hover:bg-surface-2 hover:text-fg"
        }`}
      >
        {icon}
        {label}
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <div
          id={menuId}
          className="absolute left-0 top-full z-40 mt-1.5 w-72 rounded-xl border border-line bg-surface p-1.5 shadow-card"
        >
          {groups.map((g) => (
            <div key={g.label} className="py-1">
              <p className="px-2.5 pb-1 pt-1.5 text-[11.5px] font-semibold text-fg-subtle">{g.label}</p>
              {g.items.map((it) => (
                <Link
                  key={it.href}
                  href={it.href}
                  onClick={() => setOpen(false)}
                  className="flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-[14px] text-fg hover:bg-surface-2"
                >
                  <span className="mt-0.5 text-fg-muted">{it.icon}</span>
                  <span className="min-w-0">
                    <span className="block font-medium">{it.label}</span>
                    {it.hint && <span className="block text-[12.5px] leading-snug text-fg-subtle">{it.hint}</span>}
                  </span>
                </Link>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, X } from "lucide-react";

/**
 * Calm, non-modal notice: polite live region, no sound, never steals focus, one at a time,
 * disappears on its own (paused while hovered or focused so it can always be read).
 */
export function Toast({
  id,
  text,
  actionLabel,
  dismissLabel,
  onAction,
  onDismiss,
  durationMs = 8000,
}: {
  id: number;
  text: string;
  actionLabel: string;
  dismissLabel: string;
  onAction: () => void;
  onDismiss: () => void;
  durationMs?: number;
}) {
  const [paused, setPaused] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (paused) return;
    timer.current = setTimeout(onDismiss, durationMs);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [id, paused, durationMs, onDismiss]);

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-xl border border-amber-200 bg-white p-3 shadow-lg dark:border-amber-900 dark:bg-slate-900"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
        <Bell className="h-4 w-4" aria-hidden="true" />
      </span>
      <p className="min-w-0 flex-1 text-sm font-medium text-slate-800 dark:text-slate-100">{text}</p>
      <button
        type="button"
        onClick={onAction}
        className="inline-flex min-h-[44px] cursor-pointer items-center rounded-lg px-3 text-sm font-semibold text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-blue-300 dark:hover:bg-slate-800"
      >
        {actionLabel}
      </button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={dismissLabel}
        className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-slate-400 dark:hover:bg-slate-800"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

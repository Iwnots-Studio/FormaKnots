"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Loader2, ShieldAlert } from "lucide-react";
import { focusables } from "@/lib/a11y/focusables";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { REMINDER_COPY } from "@/lib/reminders/copy";
import { normalizeInterval } from "@/lib/reminders/domain/recurrence";
import type { Recurrence, Reminder, ReminderPriority } from "@/lib/reminders/domain/types";
import { useReminders } from "@/lib/reminders/RemindersProvider";

const input =
  "min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const btnPrimary =
  "inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";
const btnSecondary =
  "inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";

function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function defaultWhen(): string {
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return toLocalInput(d);
}

export function ReminderEditor() {
  const { locale } = useAppPrefs();
  const c = REMINDER_COPY[locale];
  const { editor, closeEditor, save } = useReminders();
  if (!editor.open) return null;
  return <EditorForm key={editor.reminder?.id ?? "new"} c={c} existing={editor.reminder} onClose={closeEditor} onSave={save} />;
}

function EditorForm({
  c,
  existing,
  onClose,
  onSave,
}: {
  c: (typeof REMINDER_COPY)["id"] | (typeof REMINDER_COPY)["en"];
  existing?: Reminder;
  onClose: () => void;
  onSave: ReturnType<typeof useReminders>["save"];
}) {
  const uid = useId();
  const titleRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [title, setTitle] = useState(existing?.title ?? "");
  const [note, setNote] = useState(existing?.note ?? "");
  const [when, setWhen] = useState(existing ? toLocalInput(new Date(existing.dueAt)) : defaultWhen());
  const [freq, setFreq] = useState<Recurrence["freq"] | "none">(existing?.recurrence?.freq ?? "none");
  const [interval, setInterval_] = useState(String(existing?.recurrence?.interval ?? 1));
  const [days, setDays] = useState<number[]>([...(existing?.recurrence?.byWeekday ?? [])]);
  const [priority, setPriority] = useState<ReminderPriority>(existing?.priority ?? "normal");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [openedAt] = useState(() => Date.now());

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    titleRef.current?.focus();
    return () => {
      // Hand focus back to whatever opened the editor so keyboard users are not dropped at the top of the page.
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
      if (e.key !== "Tab" || !formRef.current) return;
      const items = focusables(formRef.current);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!formRef.current.contains(active)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const parsedWhen = new Date(when);
  const past = !Number.isNaN(parsedWhen.getTime()) && parsedWhen.getTime() < openedAt - 60_000;
  const unit = freq === "daily" ? c.unitDaily : freq === "weekly" ? c.unitWeekly : freq === "monthly" ? c.unitMonthly : c.unitYearly;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const t = title.trim();
    if (!t) return setError(c.errTitle);
    if (t.length > 120) return setError(c.errTitleLong);
    if (note.length > 500) return setError(c.errNoteLong);
    const due = new Date(when);
    if (!when || Number.isNaN(due.getTime())) return setError(c.errWhen);
    let recurrence: Recurrence | undefined;
    if (freq !== "none") {
      const n = Number(interval);
      if (!Number.isInteger(n) || n < 1 || n > 999) return setError(c.errInterval);
      recurrence = { freq, interval: normalizeInterval(n) };
      if (freq === "weekly" && days.length > 0) recurrence.byWeekday = [...days].sort((a, b) => a - b);
      if (freq === "monthly" || freq === "yearly") recurrence.anchorDay = due.getDate();
    }
    setError(null);
    setBusy(true);
    try {
      await onSave({ title: t, note: note.trim() || undefined, dueAt: due.toISOString(), recurrence, priority }, existing?.id);
      onClose();
    } catch {
      setError(c.saveError);
    } finally {
      setBusy(false);
    }
  }

  const prio: Array<[ReminderPriority, string, string]> = [
    ["quiet", c.prQuiet, c.prQuietHint],
    ["normal", c.prNormal, c.prNormalHint],
    ["important", c.prImportant, c.prImportantHint],
  ];

  return (
    <div data-reminder-editor role="dialog" aria-modal="true" aria-labelledby={`${uid}-h`} className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form
        ref={formRef}
        onSubmit={submit}
        noValidate
        className="flex max-h-[92vh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-5 shadow-xl sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        <h2 id={`${uid}-h`} className="text-lg font-bold text-slate-900 dark:text-slate-50">{existing ? c.editorEdit : c.editorNew}</h2>

        <div className="flex flex-col gap-1">
          <label htmlFor={`${uid}-t`} className="text-xs font-semibold text-slate-700 dark:text-slate-300">{c.fTitle}</label>
          <input id={`${uid}-t`} ref={titleRef} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className={input} autoComplete="off" />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${uid}-n`} className="text-xs font-semibold text-slate-700 dark:text-slate-300">{c.fNote}</label>
          <textarea id={`${uid}-n`} value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={`${input} py-2`} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${uid}-w`} className="text-xs font-semibold text-slate-700 dark:text-slate-300">{c.fWhen}</label>
          <input id={`${uid}-w`} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={input} />
          {past && <p className="text-xs text-amber-700 dark:text-amber-300">{c.pastHint}</p>}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label htmlFor={`${uid}-f`} className="text-xs font-semibold text-slate-700 dark:text-slate-300">{c.fRepeat}</label>
            <select id={`${uid}-f`} value={freq} onChange={(e) => setFreq(e.target.value as Recurrence["freq"] | "none")} className={input}>
              <option value="none">{c.repeatNone}</option>
              <option value="daily">{c.repeatDaily}</option>
              <option value="weekly">{c.repeatWeekly}</option>
              <option value="monthly">{c.repeatMonthly}</option>
              <option value="yearly">{c.repeatYearly}</option>
            </select>
          </div>
          {freq !== "none" && (
            <div className="flex flex-col gap-1">
              <label htmlFor={`${uid}-i`} className="text-xs font-semibold text-slate-700 dark:text-slate-300">{c.fEvery} ({unit})</label>
              <input id={`${uid}-i`} inputMode="numeric" value={interval} onChange={(e) => setInterval_(e.target.value.replace(/[^\d]/g, "").slice(0, 3))} className={`${input} font-mono`} />
            </div>
          )}
        </div>
        {freq === "weekly" && (
          <div role="group" aria-label={c.repeatWeekly} className="flex flex-wrap gap-1.5">
            {c.weekdays.map((d, i) => {
              const on = days.includes(i);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setDays(on ? days.filter((x) => x !== i) : [...days, i])}
                  className={`inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg border px-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"}`}
                >
                  {d}
                </button>
              );
            })}
          </div>
        )}

        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1 text-xs font-semibold text-slate-700 dark:text-slate-300">{c.fPriority}</legend>
          {prio.map(([v, label, hint]) => (
            <label key={v} className={`flex min-h-[44px] cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm ${priority === v ? "border-blue-600 bg-blue-50 dark:bg-blue-950/40" : "border-slate-200 dark:border-slate-700"}`}>
              <input type="radio" name={`${uid}-p`} value={v} checked={priority === v} onChange={() => setPriority(v)} className="mt-1" />
              <span><span className="font-semibold text-slate-900 dark:text-slate-100">{label}</span><span className="block text-xs text-slate-600 dark:text-slate-400">{hint}</span></span>
            </label>
          ))}
        </fieldset>

        <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {c.plainWarn}
        </p>

        <p role="alert" className="min-h-0 text-sm font-medium text-rose-700 empty:hidden dark:text-rose-400">{error}</p>

        <div className="sticky bottom-0 -mx-5 -mb-5 flex justify-end gap-2 border-t border-slate-100 bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
          <button type="button" onClick={onClose} className={btnSecondary}>{c.cancel}</button>
          <button type="submit" disabled={busy} className={btnPrimary}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {c.save}
          </button>
        </div>
      </form>
    </div>
  );
}

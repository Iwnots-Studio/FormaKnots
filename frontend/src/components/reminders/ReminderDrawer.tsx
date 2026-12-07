"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { AlarmClockOff, BellRing, Check, ChevronDown, KeyRound, Pencil, Plus, Repeat, Settings2, Trash2, Undo2, X } from "lucide-react";
import { focusables } from "@/lib/a11y/focusables";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { REMINDER_COPY, type ReminderCopy } from "@/lib/reminders/copy";
import { effectiveDue } from "@/lib/reminders/domain/recurrence";
import { reminderTitle, snoozeOptions } from "@/lib/reminders/domain/escalation";
import type { Reminder } from "@/lib/reminders/domain/types";
import { useReminders } from "@/lib/reminders/RemindersProvider";

const iconBtn =
  "inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800";
const field =
  "min-h-[44px] rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";

const PRIORITY_STYLE: Record<Reminder["priority"], string> = {
  quiet: "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
  normal: "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300",
  important: "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200",
};

export function ReminderDrawer() {
  const { locale } = useAppPrefs();
  const c = REMINDER_COPY[locale];
  const r = useReminders();
  const uid = useId();
  const panel = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    if (!r.drawerOpen) return;
    opener.current = document.activeElement;
    closeBtn.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector("[data-reminder-editor]")) return; // the editor dialog owns the keyboard while it is open
      if (e.key === "Escape") { r.closeDrawer(); return; }
      if (e.key !== "Tab" || !panel.current) return;
      const items = focusables(panel.current);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (!panel.current.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      (opener.current as HTMLElement | null)?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.drawerOpen]);

  if (!r.drawerOpen) return null;

  const now = new Date();
  const active = r.reminders.filter((x) => x.state === "active");
  const dueIds = new Set(r.due.map((x) => x.id));
  const dueList = active.filter((x) => dueIds.has(x.id)).sort((a, b) => +effectiveDue(a) - +effectiveDue(b));
  const upcoming = active.filter((x) => !dueIds.has(x.id)).sort((a, b) => +effectiveDue(a) - +effectiveDue(b));
  const done = r.reminders.filter((x) => x.state === "done").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-slate-900/40" onMouseDown={(e) => { if (e.target === e.currentTarget) r.closeDrawer(); }}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${uid}-h`}
        className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-slate-50 shadow-2xl dark:border-slate-800 dark:bg-slate-950"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
            <BellRing className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2 id={`${uid}-h`} className="flex-1 text-base font-bold text-slate-900 dark:text-slate-50">{c.title}</h2>
          <button type="button" onClick={() => r.openEditor()} className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
            <Plus className="h-4 w-4" aria-hidden="true" />
            {c.newReminder}
          </button>
          <button ref={closeBtn} type="button" onClick={() => r.closeDrawer()} aria-label={c.close} className={iconBtn}>
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4">
          {r.storageError && <p role="alert" className="mb-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">{c.storageError}</p>}

          <Section title={c.needsAttention} count={dueList.length}>
            {dueList.length === 0 ? <p className="text-sm text-slate-500 dark:text-slate-400">{r.reminders.length === 0 ? c.emptyAll : c.emptyDue}</p> : dueList.map((x) => <Row key={x.id} x={x} c={c} now={now} due />)}
          </Section>

          {upcoming.length > 0 && (
            <Section title={c.upcoming} count={upcoming.length}>
              {upcoming.map((x) => <Row key={x.id} x={x} c={c} now={now} />)}
            </Section>
          )}

          {done.length > 0 && (
            <details className="mt-4">
              <summary className="flex min-h-[44px] cursor-pointer items-center gap-1.5 text-sm font-semibold text-slate-600 dark:text-slate-300">
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
                {c.done} ({done.length})
              </summary>
              <div className="mt-2 flex flex-col gap-2">
                {done.map((x) => <Row key={x.id} x={x} c={c} now={now} isDone />)}
                <button type="button" onClick={() => void r.clearDone()} className={`${iconBtn} self-start`}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  {c.clearDone}
                </button>
              </div>
            </details>
          )}

          <SettingsBlock c={c} />
        </div>
      </div>
    </div>
  );
}

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section className="mt-4 first:mt-0">
      <h3 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {title}
        <span className="rounded-full bg-slate-200 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">{count}</span>
      </h3>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  );
}

function Row({ x, c, now, due = false, isDone = false }: { x: Reminder; c: ReminderCopy; now: Date; due?: boolean; isDone?: boolean }) {
  const { locale } = useAppPrefs();
  const r = useReminders();
  const [snoozing, setSnoozing] = useState(false);
  const [err, setErr] = useState(false);
  const run = async (fn: () => Promise<void>) => { try { setErr(false); await fn(); } catch { setErr(true); } };
  const title = reminderTitle(x, locale);
  const label = (a: string) => `${a}: ${title}`;
  return (
    <article className={`rounded-xl border bg-white p-3 dark:bg-slate-900 ${due ? "border-amber-300 dark:border-amber-800" : "border-slate-200 dark:border-slate-800"} ${isDone ? "opacity-70" : ""}`} data-testid="reminder-row">
      <div className="flex items-start gap-2">
        {x.source === "vault" && <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />}
        <div className="min-w-0 flex-1">
          <p className={`break-words text-sm font-semibold text-slate-900 dark:text-slate-50 ${isDone ? "line-through" : ""}`}>{title}</p>
          {x.note && <p className="mt-0.5 break-words text-xs text-slate-600 dark:text-slate-400">{x.note}</p>}
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono">{c.format(effectiveDue(x))}</span>
            {x.recurrence && <span className="inline-flex items-center gap-1"><Repeat className="h-3 w-3" aria-hidden="true" />{c.repeats}</span>}
            <span className={`rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${PRIORITY_STYLE[x.priority]}`}>
              {x.priority === "quiet" ? c.prQuiet : x.priority === "important" ? c.prImportant : c.prNormal}
            </span>
          </p>
          {x.source === "vault" && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{c.vaultHint}</p>}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {isDone ? (
          <button type="button" aria-label={label(c.reopen)} onClick={() => void run(() => r.reopen(x.id))} className={iconBtn}><Undo2 className="h-4 w-4" aria-hidden="true" />{c.reopen}</button>
        ) : (
          <>
            <button type="button" aria-label={label(c.markDone)} onClick={() => void run(() => r.complete(x.id))} className={iconBtn}><Check className="h-4 w-4" aria-hidden="true" />{c.markDone}</button>
            <button type="button" aria-label={label(c.snooze)} aria-expanded={snoozing} onClick={() => setSnoozing((v) => !v)} className={iconBtn}><AlarmClockOff className="h-4 w-4" aria-hidden="true" />{c.snooze}</button>
          </>
        )}
        {x.source === "manual" ? (
          <button type="button" aria-label={label(c.edit)} onClick={() => r.openEditor(x)} className={iconBtn}><Pencil className="h-4 w-4" aria-hidden="true" /><span className="sr-only">{c.edit}</span></button>
        ) : (
          <Link href="/vault" onClick={() => r.closeDrawer({ navigating: true })} className={iconBtn}><KeyRound className="h-4 w-4" aria-hidden="true" />{c.openVault}</Link>
        )}
        <button type="button" aria-label={label(c.remove)} onClick={() => void run(() => r.remove(x.id))} className={iconBtn}><Trash2 className="h-4 w-4" aria-hidden="true" /><span className="sr-only">{c.remove}</span></button>
      </div>
      {snoozing && (
        <div role="group" aria-label={c.snooze} className="mt-2 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2 dark:border-slate-800">
          {snoozeOptions(now, r.prefs).map((o) => (
            <button key={o.key} type="button" onClick={() => void run(async () => { await r.snooze(x.id, o.at); setSnoozing(false); })} className={iconBtn}>
              {c.snoozeOpt[o.key]}
            </button>
          ))}
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-xs font-medium text-rose-700 dark:text-rose-400">{c.saveError}</p>}
    </article>
  );
}

function SettingsBlock({ c }: { c: ReminderCopy }) {
  const r = useReminders();
  const [msg, setMsg] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const p = r.prefs;
  const uid = useId();
  return (
    <details className="mt-6 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
      <summary className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
        <Settings2 className="h-4 w-4" aria-hidden="true" />
        {c.settings}
      </summary>
      <div className="mt-2 flex flex-col gap-3">
        <fieldset className="flex flex-col gap-1">
          <legend className="text-xs font-semibold text-slate-700 dark:text-slate-300">{c.quietHours}</legend>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={`${uid}-qs`} className="text-xs text-slate-600 dark:text-slate-400">{c.quietFrom}</label>
            <input id={`${uid}-qs`} type="time" value={p.quietStart} onChange={(e) => e.target.value && r.setPrefs({ quietStart: e.target.value })} className={field} />
            <label htmlFor={`${uid}-qe`} className="text-xs text-slate-600 dark:text-slate-400">{c.quietTo}</label>
            <input id={`${uid}-qe`} type="time" value={p.quietEnd} onChange={(e) => e.target.value && r.setPrefs({ quietEnd: e.target.value })} className={field} />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{c.quietHint}</p>
        </fieldset>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={`${uid}-dg`} className="text-xs font-semibold text-slate-700 dark:text-slate-300">{c.digestAt}</label>
          <input id={`${uid}-dg`} type="time" value={p.digestTime} onChange={(e) => e.target.value && r.setPrefs({ digestTime: e.target.value })} className={field} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={`${uid}-cap`} className="text-xs font-semibold text-slate-700 dark:text-slate-300">{c.dailyCap}</label>
          <select id={`${uid}-cap`} value={p.dailyCap} onChange={(e) => r.setPrefs({ dailyCap: Number(e.target.value) })} className={field}>
            {[1, 2, 3, 5, 10].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <label className="flex min-h-[44px] cursor-pointer items-start gap-2 text-sm text-slate-800 dark:text-slate-100">
          <input
            type="checkbox"
            checked={p.osNotifications}
            disabled={waiting}
            onChange={async (e) => {
              const want = e.target.checked; // read before awaiting: React resets a controlled checkbox afterwards
              setMsg(want ? c.osWaiting : null); // the browser prompt can sit unanswered for a long time
              setWaiting(want);
              const perm = await r.setOsNotifications(want);
              setWaiting(false);
              if (!want || perm === "granted") setMsg(null);
              else if (perm === "unsupported") setMsg(c.osUnsupported);
              else setMsg(c.osDenied);
            }}
            className="mt-1"
          />
          <span><span className="font-semibold">{c.osNotif}</span><span className="block text-xs text-slate-500 dark:text-slate-400">{c.osNotifHint}</span></span>
        </label>
        {msg && <p role={waiting ? "status" : "alert"} className={`text-xs font-medium ${waiting ? "text-slate-600 dark:text-slate-300" : "text-rose-700 dark:text-rose-400"}`}>{msg}</p>}
        <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-slate-800 dark:text-slate-100">
          <input type="checkbox" checked={p.importantBypassQuiet} onChange={(e) => r.setPrefs({ importantBypassQuiet: e.target.checked })} />
          {c.bypass}
        </label>
        {!r.backgroundDelivery && <p className="text-xs text-slate-500 dark:text-slate-400">{c.onlyWhileOpen}</p>}
      </div>
    </details>
  );
}

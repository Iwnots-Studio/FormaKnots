/** Minutes after midnight for "HH:MM", or null when malformed. */
export function parseHHMM(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s).trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h <= 23 && min <= 59 ? h * 60 + min : null;
}

function minutesOf(d: Date): number {
  return d.getHours() * 60 + d.getMinutes();
}

/** Handles windows that cross midnight (22:00–07:00). Equal start and end means "off". */
export function inQuietHours(now: Date, start: string, end: string): boolean {
  const s = parseHHMM(start);
  const e = parseHHMM(end);
  if (s === null || e === null || s === e) return false;
  const cur = minutesOf(now);
  return s < e ? cur >= s && cur < e : cur >= s || cur < e;
}

/** The next moment quiet hours end (today if still ahead, otherwise tomorrow). */
export function quietEndAt(now: Date, start: string, end: string): Date {
  const e = parseHHMM(end) ?? 0;
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.floor(e / 60), e % 60, 0, 0);
  if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1);
  void start;
  return at;
}

export function localDayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Local date at HH:MM on the same day as `base`. */
export function atTime(base: Date, hhmm: string, addDays = 0): Date {
  const m = parseHHMM(hhmm) ?? 9 * 60;
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + addDays, Math.floor(m / 60), m % 60, 0, 0);
}

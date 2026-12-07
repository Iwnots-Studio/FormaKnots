import { describe, expect, it } from "vitest";
import { planScheduleAhead } from "@/lib/reminders/domain/schedule";
import { DEFAULT_PREFS, type Reminder, type ReminderPrefs } from "@/lib/reminders/domain/types";

const L = (y: number, mo: number, d: number, h = 9, mi = 0) => new Date(y, mo - 1, d, h, mi, 0, 0);
const prefs = (o: Partial<ReminderPrefs> = {}): ReminderPrefs => ({ ...DEFAULT_PREFS, osNotifications: true, ...o });

function rem(over: Partial<Reminder> = {}): Reminder {
  return {
    id: "r1", title: "Bayar listrik", dueAt: L(2026, 12, 10, 14).toISOString(), priority: "normal", state: "active",
    source: "manual", createdAt: L(2026, 12, 1).toISOString(), updatedAt: L(2026, 12, 1).toISOString(), ...over,
  };
}
const NOW = L(2026, 12, 7, 10);

describe("planScheduleAhead", () => {
  it("quiet and done reminders are never scheduled", () => {
    const out = planScheduleAhead([rem({ priority: "quiet" }), rem({ id: "r2", priority: "important", state: "done" })], NOW, prefs(), "id");
    expect(out).toEqual([]);
  });

  it("normal reminders collapse into ONE digest per day, at digest time on/after the due moment", () => {
    const a = rem({ id: "a", dueAt: L(2026, 12, 10, 14).toISOString() });
    const b = rem({ id: "b", dueAt: L(2026, 12, 10, 8).toISOString() });
    const out = planScheduleAhead([a, b], NOW, prefs({ digestTime: "09:00" }), "en");
    // a (14:00) -> next day 09:00 ; b (08:00) -> same day 09:00 : two different days, one notice each
    expect(out.map((o) => o.channel)).toEqual(["digest", "digest"]);
    expect(out[0].at).toEqual(L(2026, 12, 10, 9));
    expect(out[1].at).toEqual(L(2026, 12, 11, 9));
    expect(out.every((o) => /1 things? need/.test(o.body))).toBe(true);
  });

  it("several normal items on the same day merge and the count is shown", () => {
    const rs = [1, 2, 3].map((i) => rem({ id: `n${i}`, dueAt: L(2026, 12, 10, 6 + i).toISOString() }));
    const out = planScheduleAhead(rs, NOW, prefs({ digestTime: "09:00" }), "id");
    const digests = out.filter((o) => o.channel === "digest");
    expect(digests.reduce((n, d) => n + Number(d.body.split(" ")[0]), 0)).toBe(3);
  });

  it("important inside quiet hours is shifted to the end of quiet hours unless bypass is on", () => {
    const due = L(2026, 12, 10, 23).toISOString();
    const shifted = planScheduleAhead([rem({ priority: "important", dueAt: due })], NOW, prefs(), "id");
    expect(shifted[0].at).toEqual(L(2026, 12, 11, 7));
    const bypass = planScheduleAhead([rem({ priority: "important", dueAt: due })], NOW, prefs({ importantBypassQuiet: true }), "id");
    expect(bypass[0].at).toEqual(L(2026, 12, 10, 23));
  });

  it("an overdue important item fires shortly after now, never in the past", () => {
    const out = planScheduleAhead([rem({ priority: "important", dueAt: L(2026, 12, 1, 12).toISOString() })], NOW, prefs(), "id");
    expect(out[0].at.getTime()).toBeGreaterThan(NOW.getTime());
    expect(out[0].at.getTime() - NOW.getTime()).toBeLessThan(60_000);
  });

  it("overdue normal item is digested at the next digest time, not in the past", () => {
    const out = planScheduleAhead([rem({ dueAt: L(2026, 12, 1, 12).toISOString() })], NOW, prefs({ digestTime: "09:00" }), "id");
    expect(out[0].at.getTime()).toBeGreaterThan(NOW.getTime());
    expect(out[0].at).toEqual(L(2026, 12, 8, 9)); // today 09:00 already passed at 10:00
  });

  it("vault-derived reminders never leak the title or item id", () => {
    const v = rem({ id: "vault:abc12345", source: "vault", title: "SECRET-TITLE", priority: "important", linkedItemId: "abc12345" });
    // `key` is only hashed into a numeric OS id (never displayed); what the OS can show is title + body.
    const json = JSON.stringify(planScheduleAhead([v], NOW, prefs(), "id").map((o) => [o.title, o.body]));
    expect(json).not.toContain("SECRET-TITLE");
    expect(json).not.toContain("abc12345");
  });

  it("is capped by the limit (Android allows ~64 pending) and sorted by time", () => {
    const rs = Array.from({ length: 80 }, (_, i) => rem({ id: `i${i}`, priority: "important", dueAt: L(2027, 1, 1 + (i % 28), 10, i % 60).toISOString() }));
    const out = planScheduleAhead(rs, NOW, prefs({ importantBypassQuiet: true }), "id", 50);
    expect(out).toHaveLength(50);
    expect([...out].sort((a, b) => +a.at - +b.at)).toEqual(out);
  });

  it("garbage dueAt is skipped instead of crashing", () => {
    expect(planScheduleAhead([rem({ dueAt: "not-a-date" })], NOW, prefs(), "id")).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { advancePast, completeReminder, nextOccurrence } from "@/lib/reminders/domain/recurrence";
import { inQuietHours, parseHHMM, quietEndAt } from "@/lib/reminders/domain/quietHours";
import { planTick, reminderTitle, snoozeOptions } from "@/lib/reminders/domain/escalation";
import { planVaultSync } from "@/lib/reminders/domain/vaultReminders";
import { DEFAULT_PREFS, type Reminder, type ReminderPrefs } from "@/lib/reminders/domain/types";

const L = (y: number, mo: number, d: number, h = 9, mi = 0) => new Date(y, mo - 1, d, h, mi, 0, 0);

function rem(over: Partial<Reminder> = {}): Reminder {
  return {
    id: "r1", title: "Bayar listrik", dueAt: L(2026, 12, 7, 9).toISOString(), priority: "normal", state: "active",
    source: "manual", createdAt: L(2026, 12, 1).toISOString(), updatedAt: L(2026, 12, 1).toISOString(), ...over,
  };
}
const prefs = (o: Partial<ReminderPrefs> = {}): ReminderPrefs => ({ ...DEFAULT_PREFS, osNotifications: true, ...o });

describe("recurrence", () => {
  it("daily / weekly / monthly / yearly advance by interval", () => {
    expect(nextOccurrence(L(2026, 12, 7), { freq: "daily", interval: 3 })).toEqual(L(2026, 12, 10));
    expect(nextOccurrence(L(2026, 12, 7), { freq: "weekly", interval: 2 })).toEqual(L(2026, 12, 21));
    expect(nextOccurrence(L(2026, 12, 7), { freq: "monthly", interval: 1 })).toEqual(L(2027, 1, 7));
    expect(nextOccurrence(L(2026, 12, 7), { freq: "yearly", interval: 1 })).toEqual(L(2027, 12, 7));
  });
  it("monthly on the 31st clamps to month end and returns to the 31st (anchorDay)", () => {
    const rec = { freq: "monthly", interval: 1, anchorDay: 31 } as const;
    const feb = nextOccurrence(L(2027, 1, 31), rec);
    expect(feb).toEqual(L(2027, 2, 28));
    expect(nextOccurrence(feb, rec)).toEqual(L(2027, 3, 31));
  });
  it("Feb 29 yearly lands on Feb 28 in a common year", () => {
    expect(nextOccurrence(L(2028, 2, 29), { freq: "yearly", interval: 1, anchorDay: 29 })).toEqual(L(2029, 2, 28));
  });
  it("weekly byWeekday picks the next listed day, including later in the same week", () => {
    const mon = L(2026, 12, 7); // Monday
    expect(mon.getDay()).toBe(1);
    const rec = { freq: "weekly", interval: 1, byWeekday: [1, 3, 5] } as const;
    expect(nextOccurrence(mon, rec)).toEqual(L(2026, 12, 9));
    expect(nextOccurrence(L(2026, 12, 11), rec)).toEqual(L(2026, 12, 14));
  });
  it("weekly every 2 weeks with weekdays skips the off week", () => {
    const rec = { freq: "weekly", interval: 2, byWeekday: [1, 3] } as const;
    expect(nextOccurrence(L(2026, 12, 9), rec)).toEqual(L(2026, 12, 21));
  });
  it("garbage interval is treated as 1; unsorted/invalid weekdays are ignored", () => {
    expect(nextOccurrence(L(2026, 12, 7), { freq: "daily", interval: 0 })).toEqual(L(2026, 12, 8));
    expect(nextOccurrence(L(2026, 12, 7), { freq: "daily", interval: Number.NaN })).toEqual(L(2026, 12, 8));
    expect(nextOccurrence(L(2026, 12, 7), { freq: "weekly", interval: 1, byWeekday: [9, -1] })).toEqual(L(2026, 12, 14));
  });
  it("advancePast skips occurrences missed while the app was closed", () => {
    expect(advancePast(L(2026, 1, 1), { freq: "daily", interval: 1 }, L(2026, 12, 7, 12))).toEqual(L(2026, 12, 8));
  });
  it("completing a recurring reminder rolls it forward and clears snooze/notified; one-off becomes done", () => {
    const rolling = completeReminder(rem({ recurrence: { freq: "daily", interval: 1 }, snoozedUntil: L(2026, 12, 7, 10).toISOString(), lastNotifiedAt: L(2026, 12, 7, 9, 1).toISOString() }), L(2026, 12, 7, 9, 30));
    expect(new Date(rolling.dueAt)).toEqual(L(2026, 12, 8));
    expect(rolling.state).toBe("active");
    expect(rolling.snoozedUntil).toBeUndefined();
    expect(rolling.lastNotifiedAt).toBeUndefined();
    expect(completeReminder(rem(), L(2026, 12, 7, 9, 30)).state).toBe("done");
  });
});

describe("quiet hours", () => {
  it("handles windows that cross midnight", () => {
    expect(inQuietHours(L(2026, 12, 7, 23), "22:00", "07:00")).toBe(true);
    expect(inQuietHours(L(2026, 12, 7, 3), "22:00", "07:00")).toBe(true);
    expect(inQuietHours(L(2026, 12, 7, 7), "22:00", "07:00")).toBe(false);
    expect(inQuietHours(L(2026, 12, 7, 12), "22:00", "07:00")).toBe(false);
  });
  it("same-day window and disabled window (start == end)", () => {
    expect(inQuietHours(L(2026, 12, 7, 13), "12:00", "14:00")).toBe(true);
    expect(inQuietHours(L(2026, 12, 7, 15), "12:00", "14:00")).toBe(false);
    expect(inQuietHours(L(2026, 12, 7, 3), "08:00", "08:00")).toBe(false);
  });
  it("malformed times never throw and never silence everything", () => {
    expect(parseHHMM("25:00")).toBeNull();
    expect(parseHHMM("9am")).toBeNull();
    expect(inQuietHours(L(2026, 12, 7, 3), "abc", "07:00")).toBe(false);
  });
  it("quietEndAt is today when still ahead, otherwise tomorrow", () => {
    expect(quietEndAt(L(2026, 12, 7, 3), "22:00", "07:00")).toEqual(L(2026, 12, 7, 7));
    expect(quietEndAt(L(2026, 12, 7, 23), "22:00", "07:00")).toEqual(L(2026, 12, 8, 7));
  });
});

describe("escalation (planTick)", () => {
  const base = { prefs: prefs(), appVisible: true, osCapable: true, locale: "id" as const, notifiedToday: 0 };

  it("nothing due → nothing happens", () => {
    const r = planTick({ ...base, reminders: [rem({ dueAt: L(2026, 12, 8).toISOString() })], now: L(2026, 12, 7, 12) });
    expect(r.due).toHaveLength(0);
    expect(r.toast).toBeNull();
  });
  it("visible app: one silent toast, marked notified, and not repeated on the next tick", () => {
    const now = L(2026, 12, 7, 12);
    const first = planTick({ ...base, reminders: [rem()], now });
    expect(first.toast?.count).toBe(1);
    expect(first.toast?.text).toContain("Bayar listrik");
    const again = planTick({ ...base, reminders: [rem({ lastNotifiedAt: now.toISOString() })], now: new Date(now.getTime() + 60_000) });
    expect(again.toast).toBeNull();
    expect(again.due).toHaveLength(1); // still counted for the bell
  });
  it("many newly due reminders become ONE toast", () => {
    const rs = [rem({ id: "a" }), rem({ id: "b" }), rem({ id: "c" })];
    const r = planTick({ ...base, reminders: rs, now: L(2026, 12, 7, 12) });
    expect(r.toast?.count).toBe(3);
    expect(r.markNotified).toEqual(["a", "b", "c"]);
  });
  it("quiet priority never toasts or notifies but still counts as due", () => {
    const r = planTick({ ...base, reminders: [rem({ priority: "quiet" })], now: L(2026, 12, 7, 12) });
    expect(r.toast).toBeNull();
    expect(r.due).toHaveLength(1);
  });
  it("quiet hours hold the toast, unless an important reminder is allowed to bypass", () => {
    const now = L(2026, 12, 7, 23);
    expect(planTick({ ...base, reminders: [rem()], now }).toast).toBeNull();
    const imp = rem({ priority: "important" });
    expect(planTick({ ...base, reminders: [imp], now }).toast).toBeNull();
    expect(planTick({ ...base, prefs: prefs({ importantBypassQuiet: true }), reminders: [imp], now }).toast?.count).toBe(1);
  });
  it("a reminder held during quiet hours fires once quiet hours end (not lost)", () => {
    const r = rem({ dueAt: L(2026, 12, 7, 23).toISOString() });
    expect(planTick({ ...base, reminders: [r], now: L(2026, 12, 8, 2) }).toast).toBeNull();
    expect(planTick({ ...base, reminders: [r], now: L(2026, 12, 8, 7, 1) }).toast?.count).toBe(1);
  });
  it("snooze moves the effective due time", () => {
    const r = rem({ snoozedUntil: L(2026, 12, 7, 13).toISOString() });
    expect(planTick({ ...base, reminders: [r], now: L(2026, 12, 7, 12) }).due).toHaveLength(0);
    expect(planTick({ ...base, reminders: [r], now: L(2026, 12, 7, 13, 1) }).due).toHaveLength(1);
  });
  it("done reminders are ignored", () => {
    expect(planTick({ ...base, reminders: [rem({ state: "done" })], now: L(2026, 12, 7, 12) }).due).toHaveLength(0);
  });

  describe("app in background", () => {
    const bg = { ...base, appVisible: false };
    it("important → one coalesced OS notice; normal → digest only after digest time, once per day", () => {
      const now = L(2026, 12, 7, 10);
      const rs = [rem({ id: "i1", priority: "important" }), rem({ id: "i2", priority: "important" }), rem({ id: "n1" })];
      const r = planTick({ ...bg, reminders: rs, now });
      expect(r.notice?.body).toBe("2 pengingat penting");
      expect(r.digest?.body).toContain("3");
      const sentToday = planTick({ ...bg, reminders: [rem({ id: "n2" })], now, digestSentOn: "2026-12-07" });
      expect(sentToday.digest).toBeNull();
    });
    it("digest is not sent before the digest time", () => {
      expect(planTick({ ...bg, reminders: [rem()], now: L(2026, 12, 7, 8) }).digest).toBeNull();
    });
    it("daily cap stops OS notices", () => {
      const r = planTick({ ...bg, reminders: [rem({ priority: "important" })], now: L(2026, 12, 7, 10), notifiedToday: 3 });
      expect(r.notice).toBeNull();
    });
    it("no OS notice when the user did not enable them or permission is missing", () => {
      const i = [rem({ priority: "important" })];
      expect(planTick({ ...bg, prefs: prefs({ osNotifications: false }), reminders: i, now: L(2026, 12, 7, 10) }).notice).toBeNull();
      expect(planTick({ ...bg, osCapable: false, reminders: i, now: L(2026, 12, 7, 10) }).notice).toBeNull();
    });
    it("vault-linked reminders stay generic in OS text and never leak the item id", () => {
      const v = rem({ id: "vault:api_key_expired:abc12345", source: "vault", vaultType: "api_key_expired", title: "", linkedItemId: "abc12345", priority: "important" });
      const r = planTick({ ...bg, reminders: [v], now: L(2026, 12, 7, 10) });
      expect(r.notice?.body).toBe("1 kredensial perlu perhatian");
      expect(JSON.stringify([r.notice, r.digest, r.toast])).not.toContain("abc12345");
    });
    it("a vault reminder mixed with manual ones never lists the manual titles either", () => {
      const v = rem({ id: "vault:x:1", source: "vault", vaultType: "weak_password", title: "", priority: "important" });
      const m = rem({ id: "m", title: "Rahasia pribadi", priority: "important" });
      const r = planTick({ ...bg, reminders: [v, m], now: L(2026, 12, 7, 10) });
      expect(r.notice?.body).not.toContain("Rahasia");
    });
  });

  it("reminderTitle: generic for vault, own title for manual, localized", () => {
    const v = rem({ source: "vault", vaultType: "api_key_rotation_due", title: "" });
    expect(reminderTitle(v, "id")).toContain("dirotasi");
    expect(reminderTitle(v, "en")).toContain("rotation");
    expect(reminderTitle(rem(), "id")).toBe("Bayar listrik");
  });
});

describe("snooze options", () => {
  it("offers 'later today' only when it is still ahead, and a Monday for next week", () => {
    const morning = snoozeOptions(L(2026, 12, 7, 10), DEFAULT_PREFS).map((o) => o.key);
    expect(morning).toEqual(["hour", "afternoon", "tomorrow", "nextWeek"]);
    const evening = snoozeOptions(L(2026, 12, 7, 17), DEFAULT_PREFS).map((o) => o.key);
    expect(evening).not.toContain("afternoon");
    const nw = snoozeOptions(L(2026, 12, 7, 10), DEFAULT_PREFS).find((o) => o.key === "nextWeek")!;
    expect(nw.at.getDay()).toBe(1);
    expect(nw.at.getTime()).toBeGreaterThan(L(2026, 12, 7, 10).getTime());
    const sunday = snoozeOptions(L(2026, 12, 13, 10), DEFAULT_PREFS).find((o) => o.key === "nextWeek")!;
    expect(sunday.at).toEqual(L(2026, 12, 14, 9));
  });
});

describe("vault → reminders sync", () => {
  const now = L(2026, 12, 7, 10);
  it("creates generic reminders and maps expired keys to important", () => {
    const plan = planVaultSync([{ itemId: "i1", type: "api_key_expired", dueAt: L(2026, 12, 1).toISOString() }, { itemId: "i2", type: "weak_password" }], [], now);
    expect(plan.upserts).toHaveLength(2);
    const expired = plan.upserts.find((r) => r.vaultType === "api_key_expired")!;
    expect(expired.priority).toBe("important");
    expect(expired.title).toBe("");
    expect(plan.upserts.find((r) => r.vaultType === "weak_password")!.priority).toBe("quiet");
  });
  it("keeps the user's done/snooze state while the finding persists, and drops resolved ones", () => {
    const first = planVaultSync([{ itemId: "i1", type: "weak_password" }, { itemId: "i2", type: "old_password" }], [], now).upserts;
    const done = first.map((r) => (r.linkedItemId === "i1" ? { ...r, state: "done" as const } : r));
    const plan = planVaultSync([{ itemId: "i1", type: "weak_password" }], done, L(2026, 12, 8));
    expect(plan.upserts).toHaveLength(0); // unchanged
    expect(plan.removeIds).toEqual(["vault:old_password:i2"]);
  });
  it("a moved deadline re-arms a reminder that was marked done", () => {
    const due1 = L(2026, 12, 20).toISOString();
    const first = planVaultSync([{ itemId: "k", type: "api_key_expiring", dueAt: due1 }], [], now).upserts;
    const done = [{ ...first[0], state: "done" as const }];
    const due2 = L(2027, 3, 1).toISOString();
    const plan = planVaultSync([{ itemId: "k", type: "api_key_expiring", dueAt: due2 }], done, now);
    expect(plan.upserts[0].state).toBe("active");
    expect(plan.upserts[0].dueAt).toBe(due2);
  });
  it("duplicate findings collapse to one reminder; manual reminders are never touched", () => {
    const manual = rem({ id: "m1" });
    const plan = planVaultSync([{ itemId: "i", type: "weak_password" }, { itemId: "i", type: "weak_password" }], [manual], now);
    expect(plan.upserts).toHaveLength(1);
    expect(plan.removeIds).toEqual([]);
  });
});

"use client";

import { useEffect } from "react";
import { useReminders } from "@/lib/reminders/RemindersProvider";
import { useVaultSession } from "@/lib/vault/VaultSessionContext";

/**
 * While the vault is unlocked, mirrors its local audit into generic reminders so they keep working
 * after the vault locks. Nothing but a finding type, an optional due date and a random item id crosses over.
 */
export function VaultReminderSync() {
  const { phase, findings } = useVaultSession();
  const { syncVault, loaded } = useReminders();
  useEffect(() => {
    if (!loaded) return;
    if (phase === "unlocked") void syncVault(findings);
    else if (phase === "none") void syncVault([]); // vault deleted/never created: drop stale vault reminders
  }, [phase, findings, loaded, syncVault]);
  return null;
}

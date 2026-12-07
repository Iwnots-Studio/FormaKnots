"use client";

import { useEffect } from "react";
import { VaultApp } from "@/components/vault/VaultApp";
import { VaultReminderSync } from "@/components/reminders/VaultReminderSync";
import { useVaultSession, VaultSessionProvider } from "@/lib/vault/VaultSessionContext";

/** Locks (terminates the worker) when the user navigates away from /vault. */
function LockOnLeave() {
  const { lock } = useVaultSession();
  useEffect(() => () => lock(), [lock]);
  return null;
}

export default function VaultPage() {
  return (
    <VaultSessionProvider>
      <LockOnLeave />
      <VaultReminderSync />
      <VaultApp />
    </VaultSessionProvider>
  );
}

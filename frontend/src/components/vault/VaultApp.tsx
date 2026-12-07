"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, KeyRound, ShieldCheck } from "lucide-react";
import { useVaultSession } from "@/lib/vault/VaultSessionContext";
import { CreateVaultWizard } from "./CreateVaultWizard";
import { UnlockCard } from "./UnlockCard";
import { VaultWorkspace } from "./VaultWorkspace";
import { btn, Card, Spinner, useVaultCopy } from "./ui";

export function VaultApp() {
  const c = useVaultCopy();
  const { phase } = useVaultSession();
  const [onboarding, setOnboarding] = useState(false);

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
          <KeyRound className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-[12rem] flex-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">{c.title}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">{c.subtitle}</p>
        </div>
        <span className="order-last inline-flex items-center gap-1.5 rounded-md border border-emerald-200 sm:order-none bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          {c.badgeLocal}
        </span>
      </header>

      {phase === "checking" && (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> {c.checking}
        </p>
      )}

      {phase === "unsupported" && (
        <Card className="mx-auto w-full max-w-xl">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">{c.unsupportedTitle}</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{c.unsupportedBody}</p>
          <Link href="https://github.com/Iwnots-Studio/FormaKnots/releases" className={`${btn.primary} mt-4`} target="_blank" rel="noopener noreferrer">
            <Download className="h-4 w-4" aria-hidden="true" />
            Windows · Android
          </Link>
        </Card>
      )}

      {(phase === "none" || onboarding) && (
        <CreateVaultWizard onStart={() => setOnboarding(true)} onDone={() => setOnboarding(false)} />
      )}
      {phase === "locked" && !onboarding && <UnlockCard />}
      {phase === "unlocked" && !onboarding && <VaultWorkspace />}
    </div>
  );
}

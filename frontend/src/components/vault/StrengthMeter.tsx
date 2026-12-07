"use client";

import { useEffect, useState } from "react";
import type { ZxcvbnFactory } from "@zxcvbn-ts/core";
import { useVaultCopy } from "./ui";

let factoryPromise: Promise<ZxcvbnFactory> | null = null;

/** zxcvbn-ts (~1.4 MB dictionaries) is loaded lazily, only when a password field is shown. */
function loadFactory(): Promise<ZxcvbnFactory> {
  if (!factoryPromise) {
    factoryPromise = Promise.all([import("@zxcvbn-ts/core"), import("@zxcvbn-ts/language-common")]).then(
      ([core, common]) =>
        new core.ZxcvbnFactory({ dictionary: { ...common.dictionary }, graphs: common.adjacencyGraphs })
    );
  }
  return factoryPromise;
}

const BAR = ["bg-rose-500", "bg-orange-500", "bg-amber-500", "bg-emerald-500", "bg-emerald-600"];

export function StrengthMeter({ password, userInputs = [] }: { password: string; userInputs?: string[] }) {
  const c = useVaultCopy();
  const [score, setScore] = useState<number | null>(null);
  const inputsKey = userInputs.filter(Boolean).join("\n");

  useEffect(() => {
    let cancelled = false;
    if (!password) {
      queueMicrotask(() => !cancelled && setScore(null));
      return () => {
        cancelled = true;
      };
    }
    const t = setTimeout(() => {
      void loadFactory().then((f) => {
        if (!cancelled) setScore(f.check(password.slice(0, 100), inputsKey ? inputsKey.split("\n") : []).score);
      });
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [password, inputsKey]);

  if (score === null) return null;
  return (
    <div className="flex items-center gap-2" aria-live="polite">
      <div className="flex flex-1 gap-1" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <span
            key={i}
            className={`h-1.5 flex-1 rounded-full ${i <= score ? BAR[score] : "bg-slate-200 dark:bg-slate-800"}`}
          />
        ))}
      </div>
      <span className="w-24 text-right text-xs font-semibold text-slate-600 dark:text-slate-400">{c.strength[score]}</span>
    </div>
  );
}

"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { DEFAULT_GENERATOR, generatePassword, generatorEntropyBits, type GeneratorOptions } from "@/lib/vault/domain/generator";
import { btn, useVaultCopy } from "./ui";

export function PasswordGenerator({ onUse }: { onUse: (pw: string) => void }) {
  const c = useVaultCopy();
  const [opts, setOpts] = useState<GeneratorOptions>(DEFAULT_GENERATOR);
  const [value, setValue] = useState(() => generatePassword(DEFAULT_GENERATOR));

  const update = (next: GeneratorOptions) => {
    setOpts(next);
    try {
      setValue(generatePassword(next));
    } catch {
      /* no character set selected — keep previous value */
    }
  };

  const toggles: Array<[keyof GeneratorOptions, string]> = [
    ["lower", c.lowercase],
    ["upper", c.uppercase],
    ["digits", c.digits],
    ["symbols", c.symbols],
    ["avoidAmbiguous", c.avoidAmbiguous],
  ];

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-950">
      <div className="flex items-center gap-2">
        <output className="min-w-0 flex-1 break-all font-mono text-sm text-slate-900 dark:text-slate-100" aria-live="polite">
          {value}
        </output>
        <button type="button" className={btn.icon} aria-label={c.generate} onClick={() => update(opts)}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <label className="flex items-center gap-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
        {c.length}
        <input
          type="range"
          min={12}
          max={64}
          value={opts.length}
          onChange={(e) => update({ ...opts, length: Number(e.target.value) })}
          className="flex-1 accent-blue-600"
        />
        <span className="w-16 text-right font-mono">
          {opts.length} · {generatorEntropyBits(opts)}b
        </span>
      </label>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {toggles.map(([key, label]) => (
          <label key={key} className="flex min-h-[32px] cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={Boolean(opts[key])}
              onChange={(e) => update({ ...opts, [key]: e.target.checked })}
              className="h-4 w-4 accent-blue-600"
            />
            {label}
          </label>
        ))}
      </div>
      <button type="button" className={btn.primary} onClick={() => onUse(value)}>
        {c.use}
      </button>
    </div>
  );
}

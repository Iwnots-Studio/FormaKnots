/**
 * Kit tools: declarative tools that plug into the shared ToolWorkspace (queue, progress,
 * results, export, history, output folder) without growing its per-tool if/else chain.
 */
export type L10n = { en: string; id: string };

interface FieldBase {
  key: string;
  label: L10n;
  hint?: L10n;
  /** Only shown in Advanced mode. */
  advanced?: boolean;
  /** Show the field only when this returns true for the current params. */
  when?: (p: KitParams) => boolean;
}

export type KitField =
  | (FieldBase & { kind: "number"; default: number; unit?: string; min?: number; max?: number; step?: number; decimals?: number })
  | (FieldBase & { kind: "select"; default: string; options: { value: string; label: L10n }[] })
  | (FieldBase & { kind: "segmented"; default: string; options: { value: string; label: L10n }[] })
  | (FieldBase & { kind: "toggle"; default: boolean })
  | (FieldBase & { kind: "text"; default: string; placeholder?: string })
  | (FieldBase & { kind: "textarea"; default: string; placeholder?: string; rows?: number })
  | (FieldBase & { kind: "color"; default: string })
  | (FieldBase & { kind: "position"; default: Position9 })
  | (FieldBase & { kind: "file"; accept: string; default: null });

export type Position9 = "tl" | "tc" | "tr" | "ml" | "mc" | "mr" | "bl" | "bc" | "br";
export type KitParams = Record<string, unknown>;

export interface KitOutput {
  blob: Blob;
  filename: string;
  /** Source file this output came from (for before/after sizes). */
  source?: File;
  engine?: string;
  /** Short text shown with the result (counts, findings). */
  note?: string;
}

export interface KitContext {
  locale: "en" | "id";
  onProgress: (percent: number) => void;
  /** Worker call, or null when Browser-Only mode is on or no worker is reachable. */
  worker: ((endpoint: string, form: FormData, fallbackName: string) => Promise<{ blob: Blob; filename: string }>) | null;
}

export interface KitTool {
  slug: string;
  fields: KitField[];
  /** Generators (paper, calendars, QR…) run without input files. */
  needsFiles?: boolean;
  run: (files: File[], params: KitParams, ctx: KitContext) => Promise<KitOutput[]>;
}

export function defaultParams(kit: KitTool): KitParams {
  return Object.fromEntries(kit.fields.map((f) => [f.key, f.default]));
}

/** Typed readers so tool code stays short. */
export const num = (p: KitParams, k: string, d = 0): number => {
  const v = Number(p[k]);
  return Number.isFinite(v) ? v : d;
};
export const str = (p: KitParams, k: string, d = ""): string => (typeof p[k] === "string" ? (p[k] as string) : d);
export const bool = (p: KitParams, k: string): boolean => p[k] === true;
export const fileParam = (p: KitParams, k: string): File | null => (p[k] instanceof File ? (p[k] as File) : null);

export class KitError extends Error {}

/** Password generator using crypto.getRandomValues with rejection sampling (no modulo bias). */

export interface GeneratorOptions {
  length: number;
  lower: boolean;
  upper: boolean;
  digits: boolean;
  symbols: boolean;
  /** Drop look-alikes such as 0/O, 1/l/I. */
  avoidAmbiguous: boolean;
}

export const DEFAULT_GENERATOR: GeneratorOptions = {
  length: 20,
  lower: true,
  upper: true,
  digits: true,
  symbols: true,
  avoidAmbiguous: true,
};

const SETS = {
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.?/~",
} as const;
const AMBIGUOUS = /[0O1lI|]/g;

/** Uniform integer in [0, max) — rejects values from the biased tail of the 32-bit range. */
export function secureRandomInt(max: number, random: (buf: Uint32Array) => void = (b) => crypto.getRandomValues(b)): number {
  if (!Number.isInteger(max) || max <= 0 || max > 2 ** 32) throw new RangeError("max out of range");
  const limit = Math.floor(2 ** 32 / max) * max;
  const buf = new Uint32Array(1);
  for (;;) {
    random(buf);
    if (buf[0] < limit) return buf[0] % max;
  }
}

export function generatePassword(opts: GeneratorOptions = DEFAULT_GENERATOR): string {
  const length = Math.min(128, Math.max(8, Math.floor(opts.length)));
  const pools = (Object.keys(SETS) as Array<keyof typeof SETS>)
    .filter((k) => opts[k])
    .map((k) => (opts.avoidAmbiguous ? SETS[k].replace(AMBIGUOUS, "") : SETS[k]));
  if (pools.length === 0) throw new Error("Pick at least one character set.");
  const all = pools.join("");
  // One character from each chosen set, the rest from the union, then Fisher–Yates shuffle.
  const chars = pools.map((p) => p[secureRandomInt(p.length)]);
  while (chars.length < length) chars.push(all[secureRandomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = secureRandomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

/** Shannon-style upper bound of the generator's entropy, in bits (for the UI readout). */
export function generatorEntropyBits(opts: GeneratorOptions): number {
  const size = (Object.keys(SETS) as Array<keyof typeof SETS>)
    .filter((k) => opts[k])
    .reduce((n, k) => n + (opts.avoidAmbiguous ? SETS[k].replace(AMBIGUOUS, "") : SETS[k]).length, 0);
  return size > 0 ? Math.round(opts.length * Math.log2(size)) : 0;
}

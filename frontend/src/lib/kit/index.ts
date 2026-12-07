import { ACROBAT_KITS } from "./acrobat";
import { PREPRESS_KITS } from "./prepress";
import type { KitTool } from "./types";

export const KITS: Record<string, KitTool> = Object.fromEntries([...ACROBAT_KITS, ...PREPRESS_KITS].map((k) => [k.slug, k]));

export function getKit(slug: string): KitTool | undefined {
  return KITS[slug];
}

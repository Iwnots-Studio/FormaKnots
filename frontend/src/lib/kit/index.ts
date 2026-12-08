import { ACROBAT_KITS } from "./acrobat";
import { MAKE_KITS } from "./make";
import { PREPRESS_KITS } from "./prepress";
import { SCAN_KITS } from "./scan";
import type { KitTool } from "./types";

export const KITS: Record<string, KitTool> = Object.fromEntries([...ACROBAT_KITS, ...PREPRESS_KITS, ...MAKE_KITS, ...SCAN_KITS].map((k) => [k.slug, k]));

export function getKit(slug: string): KitTool | undefined {
  return KITS[slug];
}

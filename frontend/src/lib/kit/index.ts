import { ACROBAT_KITS } from "./acrobat";
import type { KitTool } from "./types";

export const KITS: Record<string, KitTool> = Object.fromEntries([...ACROBAT_KITS].map((k) => [k.slug, k]));

export function getKit(slug: string): KitTool | undefined {
  return KITS[slug];
}

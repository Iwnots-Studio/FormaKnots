/**
 * Pure pixel-level Magic Restore, Magic Remove, soft brush painting, and mask compositing
 * for interactive Background Remover touch-up directly on processed image results.
 */

export type BgEditToolMode =
  | "magic-restore"
  | "magic-remove"
  | "brush-restore"
  | "brush-remove"
  | "pan";

export interface MagicEditOptions {
  origRgba: Uint8ClampedArray;
  alphaMask: Uint8ClampedArray;
  width: number;
  height: number;
  seedX: number;
  seedY: number;
  mode: "magic-restore" | "magic-remove";
  radius: number;
  tolerance: number;
  softnessPx?: number;
  hintMask?: Uint8ClampedArray | null;
}

export interface BrushStrokeOptions {
  alphaMask: Uint8ClampedArray;
  width: number;
  height: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  radius: number;
  mode: "restore" | "remove";
  softnessPx?: number;
  hintMask?: Uint8ClampedArray | null;
}

function clampInt(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

function rgbDist(
  data: Uint8ClampedArray,
  idxA: number,
  idxB: number
): number {
  const dr = data[idxA] - data[idxB];
  const dg = data[idxA + 1] - data[idxB + 1];
  const db = data[idxA + 2] - data[idxB + 2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/**
 * Apply an edge-aware, color-similarity Magic Restore or Magic Remove region fill
 * bounded locally around the pointed coordinate `(seedX, seedY)`.
 */
export function applyMagicRegionMask({
  origRgba,
  alphaMask,
  width,
  height,
  seedX,
  seedY,
  mode,
  radius,
  tolerance,
  softnessPx = 1,
  hintMask = null,
}: MagicEditOptions): number {
  if (width <= 0 || height <= 0) return 0;

  const sx = clampInt(Math.round(seedX), 0, width - 1);
  const sy = clampInt(Math.round(seedY), 0, height - 1);
  const spread = Math.max(4, Math.round(radius));

  const minX = Math.max(0, sx - spread);
  const maxX = Math.min(width - 1, sx + spread);
  const minY = Math.max(0, sy - spread);
  const maxY = Math.min(height - 1, sy + spread);
  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;

  const seedRgbaIdx = (sy * width + sx) * 4;
  // Tolerance 1..100 maps cleanly into RGB Euclidean distance (~12..195)
  const seedThresh = Math.max(10, tolerance * 1.95);
  const stepThresh = Math.max(14, tolerance * 1.25);

  const visited = new Uint8Array(boxW * boxH);
  const matched = new Uint8Array(boxW * boxH);
  const queueX = new Int32Array(boxW * boxH);
  const queueY = new Int32Array(boxW * boxH);

  let head = 0;
  let tail = 0;

  const startLocal = (sy - minY) * boxW + (sx - minX);
  visited[startLocal] = 1;
  matched[startLocal] = 1;
  queueX[tail] = sx;
  queueY[tail] = sy;
  tail += 1;

  const spreadSq = spread * spread;
  const targetAlpha = mode === "magic-restore" ? 255 : 0;

  let touched = 0;
  while (head < tail) {
    const cx = queueX[head];
    const cy = queueY[head];
    head += 1;

    const cPix = cy * width + cx;
    const cRgba = cPix * 4;
    if (alphaMask[cPix] !== targetAlpha) {
      alphaMask[cPix] = targetAlpha;
      touched += 1;
    }
    if (hintMask) {
      hintMask[cPix] = 255;
    }

    // Check 4-connected neighbors within aimed spread circle and edge contrast bounds
    const nxCoords = [cx - 1, cx + 1, cx, cx];
    const nyCoords = [cy, cy, cy - 1, cy + 1];
    for (let k = 0; k < 4; k += 1) {
      const nx = nxCoords[k];
      const ny = nyCoords[k];
      if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;

      const dx = nx - sx;
      const dy = ny - sy;
      if (dx * dx + dy * dy > spreadSq) continue;

      const nLocal = (ny - minY) * boxW + (nx - minX);
      if (visited[nLocal]) continue;
      visited[nLocal] = 1;

      const nRgba = (ny * width + nx) * 4;
      if (
        rgbDist(origRgba, nRgba, seedRgbaIdx) <= seedThresh &&
        rgbDist(origRgba, nRgba, cRgba) <= stepThresh
      ) {
        matched[nLocal] = 1;
        queueX[tail] = nx;
        queueY[tail] = ny;
        tail += 1;
      }
    }
  }

  // Subtle 1px edge smoothing on the outer fringe of the magic region
  if (softnessPx > 0 && tail > 0) {
    for (let i = 0; i < tail; i += 1) {
      const cx = queueX[i];
      const cy = queueY[i];
      const lx = cx - minX;
      const ly = cy - minY;
      const isEdge =
        (lx > 0 && !matched[ly * boxW + (lx - 1)]) ||
        (lx < boxW - 1 && !matched[ly * boxW + (lx + 1)]) ||
        (ly > 0 && !matched[(ly - 1) * boxW + lx]) ||
        (ly < boxH - 1 && !matched[(ly + 1) * boxW + lx]);
      if (!isEdge) continue;

      const pix = cy * width + cx;
      if (mode === "magic-restore") {
        alphaMask[pix] = Math.max(alphaMask[pix], softnessPx >= 2 ? 190 : 220);
      } else {
        alphaMask[pix] = Math.min(alphaMask[pix], softnessPx >= 2 ? 55 : 28);
      }
    }
  }

  return touched;
}

/**
 * Paint a soft-edged circular restore or erase brush dab interpolated smoothly along a stroke.
 */
export function paintBrushMaskStroke({
  alphaMask,
  width,
  height,
  x0,
  y0,
  x1,
  y1,
  radius,
  mode,
  softnessPx = 1,
  hintMask = null,
}: BrushStrokeOptions): number {
  if (width <= 0 || height <= 0) return 0;

  const r = Math.max(1, radius);
  const soft = Math.max(0, softnessPx);
  const outerR = r + soft;
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist / Math.max(1, r * 0.28)));

  let touched = 0;
  for (let s = 0; s <= steps; s += 1) {
    const t = steps === 0 ? 1 : s / steps;
    const cx = x0 + (x1 - x0) * t;
    const cy = y0 + (y1 - y0) * t;

    const minX = Math.max(0, Math.floor(cx - outerR));
    const maxX = Math.min(width - 1, Math.ceil(cx + outerR));
    const minY = Math.max(0, Math.floor(cy - outerR));
    const maxY = Math.min(height - 1, Math.ceil(cy + outerR));

    for (let y = minY; y <= maxY; y += 1) {
      const dy = y - cy;
      for (let x = minX; x <= maxX; x += 1) {
        const dx = x - cx;
        const d = Math.hypot(dx, dy);
        if (d > outerR) continue;

        const weight = d <= r ? 1 : soft > 0 ? Math.max(0, 1 - (d - r) / soft) : 0;
        if (weight <= 0) continue;

        const pix = y * width + x;
        const prev = alphaMask[pix];
        if (mode === "restore") {
          const nextVal = Math.max(prev, Math.round(weight * 255));
          if (nextVal !== prev) {
            alphaMask[pix] = nextVal;
            touched += 1;
          }
        } else {
          const nextVal = Math.min(prev, Math.round((1 - weight) * 255));
          if (nextVal !== prev) {
            alphaMask[pix] = nextVal;
            touched += 1;
          }
        }
        if (hintMask && weight >= 0.5) {
          hintMask[pix] = 255;
        }
      }
    }
  }

  return touched;
}

export function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "");
  if (clean.length !== 6) return [255, 255, 255];
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [
    Number.isFinite(r) ? r : 255,
    Number.isFinite(g) ? g : 255,
    Number.isFinite(b) ? b : 255,
  ];
}

/**
 * Render `origRgba` masked by `alphaMask` into `outRgba` (with optional solid/blurred backdrop).
 */
export function compositeAlphaMaskRgba(
  origRgba: Uint8ClampedArray,
  alphaMask: Uint8ClampedArray,
  outRgba: Uint8ClampedArray,
  options?: {
    bgMode: "transparent" | "solid" | "blur";
    bgColorHex?: string;
    blurredRgba?: Uint8ClampedArray | null;
    forceOpaque?: boolean;
  }
): void {
  const bgMode = options?.bgMode ?? "transparent";
  const forceOpaque = options?.forceOpaque ?? false;
  const [sr, sg, sb] = hexToRgbTuple(options?.bgColorHex ?? "#FFFFFF");
  const blurSrc = options?.blurredRgba ?? null;

  const pixelCount = alphaMask.length;
  for (let i = 0; i < pixelCount; i += 1) {
    const p = i * 4;
    const alpha = alphaMask[i];
    if (bgMode === "solid" || (bgMode === "transparent" && forceOpaque)) {
      const a = alpha / 255;
      const inv = 1 - a;
      outRgba[p] = Math.round(origRgba[p] * a + sr * inv);
      outRgba[p + 1] = Math.round(origRgba[p + 1] * a + sg * inv);
      outRgba[p + 2] = Math.round(origRgba[p + 2] * a + sb * inv);
      outRgba[p + 3] = 255;
    } else if (bgMode === "blur" && blurSrc) {
      const a = alpha / 255;
      const inv = 1 - a;
      outRgba[p] = Math.round(origRgba[p] * a + blurSrc[p] * inv);
      outRgba[p + 1] = Math.round(origRgba[p + 1] * a + blurSrc[p + 1] * inv);
      outRgba[p + 2] = Math.round(origRgba[p + 2] * a + blurSrc[p + 2] * inv);
      outRgba[p + 3] = 255;
    } else {
      outRgba[p] = origRgba[p];
      outRgba[p + 1] = origRgba[p + 1];
      outRgba[p + 2] = origRgba[p + 2];
      outRgba[p + 3] = alpha;
    }
  }
}

/**
 * Pure image routines for the Scan tools: document detection, perspective warp, clean-up
 * filters, ink extraction and smart page cuts. They work on plain RGBA buffers (no DOM),
 * so they run in tests and could move to a Web Worker unchanged.
 */
export interface Img {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}
export type Pt = { x: number; y: number };
/** Corners in order: top-left, top-right, bottom-right, bottom-left. */
export type Quad = [Pt, Pt, Pt, Pt];

export const makeImg = (width: number, height: number): Img => ({ data: new Uint8ClampedArray(width * height * 4), width, height });

export function toGray(img: Img): Uint8Array {
  const g = new Uint8Array(img.width * img.height);
  const d = img.data;
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
  return g;
}

/** Otsu threshold of a gray buffer. */
export function otsu(gray: Uint8Array): number {
  const hist = new Array(256).fill(0);
  for (const v of gray) hist[v]++;
  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let t = 127;
  for (let i = 0; i < 256; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      t = i;
    }
  }
  return t;
}

/** Nearest-neighbour downscale so the long side is at most `max` px. */
export function downscale(img: Img, max: number): { img: Img; scale: number } {
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  if (scale === 1) return { img, scale };
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const out = makeImg(w, h);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(img.height - 1, Math.floor(y / scale));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(img.width - 1, Math.floor(x / scale));
      out.data.set(img.data.subarray((sy * img.width + sx) * 4, (sy * img.width + sx) * 4 + 4), (y * w + x) * 4);
    }
  }
  return { img: out, scale };
}

/**
 * Find a bright document (paper, ID card) on a darker background: Otsu mask, largest
 * connected region, then its extreme corners. Null when no clear document stands out.
 */
export function findQuad(img: Img): Quad | null {
  const { img: small, scale } = downscale(img, 480);
  const { width: w, height: h } = small;
  const gray = toGray(small);
  const t = otsu(gray);
  const seen = new Uint8Array(w * h);
  let best: number[] = [];
  const stack: number[] = [];
  for (let start = 0; start < gray.length; start++) {
    if (seen[start] || gray[start] <= t) continue;
    const region: number[] = [];
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const p = stack.pop()!;
      region.push(p);
      const x = p % w;
      const y = (p - x) / w;
      const visit = (q: number) => {
        if (!seen[q] && gray[q] > t) {
          seen[q] = 1;
          stack.push(q);
        }
      };
      if (x > 0) visit(p - 1);
      if (x < w - 1) visit(p + 1);
      if (y > 0) visit(p - w);
      if (y < h - 1) visit(p + w);
    }
    if (region.length > best.length) best = region;
  }
  const frac = best.length / (w * h);
  if (frac < 0.12 || frac > 0.97) return null;
  let tl = Infinity, br = -Infinity, tr = -Infinity, bl = Infinity;
  const c: Pt[] = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }];
  for (const p of best) {
    const x = p % w;
    const y = (p - x) / w;
    if (x + y < tl) { tl = x + y; c[0] = { x, y }; }
    if (x - y > tr) { tr = x - y; c[1] = { x: x + 1, y }; }
    if (x + y > br) { br = x + y; c[2] = { x: x + 1, y: y + 1 }; }
    if (x - y < bl) { bl = x - y; c[3] = { x, y: y + 1 }; }
  }
  return c.map((q) => ({ x: Math.min(img.width, q.x / scale), y: Math.min(img.height, q.y / scale) })) as Quad;
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Output size that keeps the quad's proportions. */
export function quadSize(q: Quad): { w: number; h: number } {
  return { w: Math.max(dist(q[0], q[1]), dist(q[3], q[2])), h: Math.max(dist(q[0], q[3]), dist(q[1], q[2])) };
}

/** Homography mapping the output rectangle (0..w, 0..h) onto the source quad. */
export function homography(q: Quad, w: number, h: number): number[] {
  const src: Pt[] = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x: u, y: v } = src[i];
    const { x, y } = q[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  }
  // Gaussian elimination with partial pivoting.
  for (let col = 0; col < 8; col++) {
    let piv = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    [A[col], A[piv]] = [A[piv], A[col]];
    [b[col], b[piv]] = [b[piv], b[col]];
    for (let r = 0; r < 8; r++) {
      if (r === col) continue;
      const f = A[r][col] / A[col][col];
      for (let k = col; k < 8; k++) A[r][k] -= f * A[col][k];
      b[r] -= f * b[col];
    }
  }
  return [...b.map((v, i) => v / A[i][i]), 1];
}

export function applyH(H: number[], u: number, v: number): Pt {
  const d = H[6] * u + H[7] * v + H[8];
  return { x: (H[0] * u + H[1] * v + H[2]) / d, y: (H[3] * u + H[4] * v + H[5]) / d };
}

/** Perspective-correct `q` of `src` into a w × h image (bilinear). */
export function warp(src: Img, q: Quad, w: number, h: number): Img {
  const out = makeImg(w, h);
  const H = homography(q, w, h);
  const sw = src.width;
  const sh = src.height;
  const s = src.data;
  const o = out.data;
  for (let v = 0; v < h; v++) {
    for (let u = 0; u < w; u++) {
      const d = H[6] * (u + 0.5) + H[7] * (v + 0.5) + H[8];
      let x = (H[0] * (u + 0.5) + H[1] * (v + 0.5) + H[2]) / d - 0.5;
      let y = (H[3] * (u + 0.5) + H[4] * (v + 0.5) + H[5]) / d - 0.5;
      x = Math.max(0, Math.min(sw - 1.001, x));
      y = Math.max(0, Math.min(sh - 1.001, y));
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const fx = x - x0;
      const fy = y - y0;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + sw * 4;
      const i11 = i01 + 4;
      const j = (v * w + u) * 4;
      for (let c = 0; c < 4; c++)
        o[j + c] = (s[i00 + c] * (1 - fx) + s[i10 + c] * fx) * (1 - fy) + (s[i01 + c] * (1 - fx) + s[i11 + c] * fx) * fy;
    }
  }
  return out;
}

/** Box blur of a gray buffer with an integral image (radius in px). */
export function boxBlur(gray: Uint8Array | Float32Array, w: number, h: number, r: number): Float32Array {
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x];
      I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const sum = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
      out[y * w + x] = sum / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

export type ScanFilter = "auto" | "bw" | "gray" | "color" | "none";

/**
 * Clean-up filters, in place.
 * - auto: divide out uneven lighting (shadows), then stretch contrast.
 * - bw: adaptive threshold for crisp black text on white.
 * - gray: auto, then grayscale. color: auto with a saturation boost.
 */
export function applyFilter(img: Img, filter: ScanFilter): Img {
  if (filter === "none") return img;
  const { width: w, height: h, data: d } = img;
  const gray = toGray(img);
  const r = Math.max(8, Math.round(Math.max(w, h) / 24));
  if (filter === "bw") {
    const mean = boxBlur(gray, w, h, Math.max(6, Math.round(Math.max(w, h) / 60)));
    for (let i = 0, j = 0; j < gray.length; i += 4, j++) {
      const v = gray[j] < mean[j] * 0.86 ? 0 : 255;
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    return img;
  }
  // Background = blurred brightness; brighten each pixel by how far its local paper is from white.
  const bg = boxBlur(gray, w, h, r);
  for (let i = 0, j = 0; j < gray.length; i += 4, j++) {
    const k = 245 / Math.max(40, bg[j]);
    for (let c = 0; c < 3; c++) d[i + c] = Math.min(255, d[i + c] * k);
  }
  // Contrast stretch on the 1st..99th percentile of brightness.
  const g2 = toGray(img);
  const hist = new Array(256).fill(0);
  for (const v of g2) hist[v]++;
  const pick = (f: number) => {
    let acc = 0;
    for (let i = 0; i < 256; i++) if ((acc += hist[i]) >= f * g2.length) return i;
    return 255;
  };
  const lo = pick(0.01);
  const hi = Math.max(lo + 1, pick(0.99));
  const span = 255 / (hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    for (let c = 0; c < 3; c++) d[i + c] = (d[i + c] - lo) * span;
    if (filter === "gray") d[i] = d[i + 1] = d[i + 2] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    else if (filter === "color") {
      const m = (d[i] + d[i + 1] + d[i + 2]) / 3;
      for (let c = 0; c < 3; c++) d[i + c] = m + (d[i + c] - m) * 1.35;
    }
  }
  return img;
}

/**
 * Pull ink out of a photo of paper: alpha follows darkness above the paper level, colour
 * is the original ink or a fixed colour. Returns the image cropped to the ink with padding.
 */
export function extractInk(img: Img, o: { sensitivity: number; color: [number, number, number] | null; pad: number }): Img {
  const { width: w, height: h, data: d } = img;
  const gray = toGray(img);
  // Paper level from local brightness, so shadows across the page do not become ink.
  const paper = boxBlur(gray, w, h, Math.max(8, Math.round(Math.max(w, h) / 20)));
  const t = otsu(gray);
  const out = makeImg(w, h);
  const cut = 0.1 + (1 - o.sensitivity / 100) * 0.3; // fraction darker than paper that counts as ink
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const j = y * w + x;
      const p = Math.max(paper[j], t + 1);
      const dark = (p - gray[j]) / p;
      const a = Math.max(0, Math.min(1, (dark - cut) / 0.18));
      if (a <= 0) continue;
      const i = j * 4;
      if (o.color) out.data.set(o.color, i);
      else out.data.set([d[i] * 0.85, d[i + 1] * 0.85, d[i + 2] * 0.85], i);
      out.data[i + 3] = Math.round(a * 255);
      if (a > 0.5) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
    }
  if (x1 < 0) return makeImg(1, 1);
  return crop(out, Math.max(0, x0 - o.pad), Math.max(0, y0 - o.pad), Math.min(w, x1 + o.pad + 1), Math.min(h, y1 + o.pad + 1));
}

export function crop(img: Img, x0: number, y0: number, x1: number, y1: number): Img {
  const w = x1 - x0;
  const h = y1 - y0;
  const out = makeImg(w, h);
  for (let y = 0; y < h; y++) out.data.set(img.data.subarray(((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x1) * 4), y * w * 4);
  return out;
}

/** Trim near-uniform margins (receipts, screenshots); keeps `pad` px. */
export function trimMargins(img: Img, pad = 8): Img {
  const { width: w, height: h } = img;
  const gray = toGray(img);
  const bg = gray[0];
  const ink = (x: number, y: number) => Math.abs(gray[y * w + x] - bg) > 40;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (ink(x, y)) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return img;
  return crop(img, Math.max(0, x0 - pad), Math.max(0, y0 - pad), Math.min(w, x1 + pad + 1), Math.min(h, y1 + pad + 1));
}

/**
 * Where to cut a tall image into pages of `pageH` px: each cut moves up to the emptiest
 * row within `slack` of the ideal line, so text lines are not sliced in half.
 */
export function smartCuts(img: Img, pageH: number, slack = 0.15): number[] {
  const { width: w, height: h } = img;
  const gray = toGray(img);
  // Background = the most common brightness along the left and right edges; anything clearly
  // different (text, chat bubbles, table fills) counts as content, so cuts land in true gaps.
  const hist = new Array(256).fill(0);
  const edge = Math.min(3, Math.floor(w / 2));
  for (let y = 0; y < h; y++)
    for (let k = 0; k < edge; k++) {
      hist[gray[y * w + k]]++;
      hist[gray[y * w + w - 1 - k]]++;
    }
  const bg = hist.indexOf(Math.max(...hist));
  const rowInk = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    let n = 0;
    for (let x = 0; x < w; x++) if (Math.abs(gray[y * w + x] - bg) > 12) n++;
    rowInk[y] = n;
  }
  const cuts: number[] = [];
  let top = 0;
  while (h - top > pageH) {
    const ideal = top + pageH;
    let best = ideal;
    let bestInk = Infinity;
    for (let y = ideal; y >= ideal - Math.round(pageH * slack) && y > top + pageH / 2; y--) {
      // Prefer clean rows, then the one closest to the ideal line.
      if (rowInk[y] < bestInk) {
        bestInk = rowInk[y];
        best = y;
        if (bestInk === 0) break;
      }
    }
    cuts.push(best);
    top = best;
  }
  return cuts;
}

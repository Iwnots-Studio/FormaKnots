import { describe, expect, it } from "vitest";
import { applyFilter, applyH, crop, extractInk, findQuad, homography, makeImg, smartCuts, trimMargins, warp, type Img, type Quad } from "@/lib/scan/image";

/** Fill a rectangle (or a convex quad via a point test) with a gray level. */
function paint(img: Img, inside: (x: number, y: number) => boolean, v: number) {
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++)
      if (inside(x, y)) {
        const i = (y * img.width + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
}
const at = (img: Img, x: number, y: number) => img.data[(y * img.width + x) * 4];
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

describe("scan image helpers", () => {
  it("homography maps the output rectangle corners back onto the quad", () => {
    const q: Quad = [{ x: 10, y: 20 }, { x: 190, y: 5 }, { x: 205, y: 150 }, { x: 0, y: 140 }];
    const H = homography(q, 100, 60);
    const corners = [applyH(H, 0, 0), applyH(H, 100, 0), applyH(H, 100, 60), applyH(H, 0, 60)];
    corners.forEach((c, i) => {
      expect(c.x).toBeCloseTo(q[i].x, 4);
      expect(c.y).toBeCloseTo(q[i].y, 4);
    });
  });

  it("finds a bright tilted page on a dark table and warps it upright", () => {
    const img = makeImg(320, 240);
    paint(img, () => true, 40);
    // Tilted page: corners (60,30) (270,50) (250,210) (50,190).
    const q: Quad = [{ x: 60, y: 30 }, { x: 270, y: 50 }, { x: 250, y: 210 }, { x: 50, y: 190 }];
    const side = (a: { x: number; y: number }, b: { x: number; y: number }, x: number, y: number) => (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
    paint(img, (x, y) => [0, 1, 2, 3].every((k) => side(q[k], q[(k + 1) % 4], x, y) >= 0), 235);
    // A dark mark near the page's top-left corner.
    paint(img, (x, y) => x >= 75 && x < 85 && y >= 45 && y < 55, 10);

    const found = findQuad(img)!;
    expect(found).not.toBeNull();
    found.forEach((c, i) => {
      expect(near(c.x, q[i].x, 6)).toBe(true);
      expect(near(c.y, q[i].y, 6)).toBe(true);
    });
    const out = warp(img, found, 200, 150);
    expect(out.width).toBe(200);
    // Centre is paper, the mark lands in the top-left area.
    expect(at(out, 100, 75)).toBeGreaterThan(200);
    let dark = 0;
    for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) if (at(out, x, y) < 80) dark++;
    expect(dark).toBeGreaterThan(20);
  });

  it("returns null when nothing stands out from the background", () => {
    const img = makeImg(100, 100);
    paint(img, () => true, 128);
    expect(findQuad(img)).toBeNull();
  });

  it("black & white filter keeps text dark under a shadow and turns paper white", () => {
    const img = makeImg(200, 100);
    paint(img, (x) => x < 100, 230);
    paint(img, (x) => x >= 100, 150); // shadowed half
    paint(img, (x, y) => y >= 45 && y < 50 && x >= 20 && x < 180, 60); // a text stroke across both
    applyFilter(img, "bw");
    expect(at(img, 50, 20)).toBe(255);
    expect(at(img, 150, 20)).toBe(255);
    expect(at(img, 50, 47)).toBe(0);
    expect(at(img, 150, 47)).toBe(0);
  });

  it("cuts long pages in the gaps between text lines", () => {
    const img = makeImg(50, 1000);
    paint(img, () => true, 250);
    // Text lines 20px tall every 50px; gaps between.
    for (let top = 10; top < 1000; top += 50) paint(img, (x, y) => y >= top && y < top + 20 && x > 5 && x < 45, 20);
    const cuts = smartCuts(img, 300);
    expect(cuts.length).toBe(3);
    for (const c of cuts) {
      const inLine = (c - 10) % 50 < 20 && c >= 10;
      expect(inLine).toBe(false);
    }
  });

  it("does not cut inside a light chat bubble", () => {
    const img = makeImg(60, 900);
    paint(img, () => true, 255);
    // Bubbles 100px tall with light fill and two text lines, 40px gaps; the search window
    // (45% of a 330px page) always spans at least one gap.
    for (let top = 20; top < 900; top += 140) {
      paint(img, (x, y) => y >= top && y < top + 100 && x > 4 && x < 56, 232);
      for (const ty of [top + 20, top + 60]) paint(img, (x, y) => y >= ty && y < ty + 20 && x > 10 && x < 50, 20);
    }
    const cuts = smartCuts(img, 330, 0.45);
    expect(cuts.length).toBeGreaterThan(1);
    for (const c of cuts) expect((c - 20) % 140).toBeGreaterThanOrEqual(100);
  });

  it("trims uniform margins and crops exactly", () => {
    const img = makeImg(100, 80);
    paint(img, () => true, 255);
    paint(img, (x, y) => x >= 30 && x < 60 && y >= 20 && y < 50, 0);
    const t = trimMargins(img, 2);
    expect([t.width, t.height]).toEqual([34, 34]);
    const c = crop(img, 30, 20, 40, 25);
    expect([c.width, c.height, at(c, 0, 0)]).toEqual([10, 5, 0]);
  });

  it("extracts ink as transparent pixels in the chosen colour, cropped with padding", () => {
    const img = makeImg(200, 120);
    paint(img, () => true, 225);
    paint(img, (x, y) => y >= 55 && y < 60 && x >= 40 && x < 160, 30); // stroke
    const ink = extractInk(img, { sensitivity: 50, color: [18, 52, 150], pad: 4 });
    expect(ink.width).toBe(120 + 8);
    expect(ink.height).toBe(5 + 8);
    const centre = ((6 * ink.width) + 60) * 4;
    expect(Array.from(ink.data.slice(centre, centre + 4))).toEqual([18, 52, 150, 255]);
    expect(ink.data[3]).toBe(0); // paper corner is transparent
  });
});

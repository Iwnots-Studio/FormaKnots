import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { DEFAULT_SPEC, foldPositions, planJob, saddleOrder, type PrintSpec, type SrcPage } from "@/lib/print/plan";
import { prepareSources, renderPlan, toDisplayed, toUnrotated } from "@/lib/print/render";
import { mm, paperDims, parseLength } from "@/lib/print/units";

const card: SrcPage = { w: mm(85), h: mm(55), bleed: 0 };
const spec = (over: Partial<PrintSpec>): PrintSpec => ({ ...DEFAULT_SPEC, ...over });
const near = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol;

async function samplePdf(count: number, wMm = 148, hMm = 210, rotate = 0): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= count; i++) {
    const p = doc.addPage([mm(wMm), mm(hMm)]);
    p.drawText(`P${i}`, { x: 20, y: 20, size: 24, font });
    if (rotate) p.setRotation({ type: "degrees", angle: rotate } as never);
  }
  return doc.save();
}

describe("units", () => {
  it("parses arithmetic and unit suffixes without eval", () => {
    expect(parseLength("210/3", "mm")).toBe(70);
    expect(parseLength("1in", "mm")).toBeCloseTo(25.4);
    expect(parseLength("(10 + 2) * 2", "mm")).toBe(24);
    expect(parseLength("alert(1)", "mm")).toBeNull();
    expect(parseLength("3 +", "mm")).toBeNull();
  });
  it("knows A3+ (32×48 cm) used by digital print shops, and lays out cards on it", () => {
    const { w, h } = paperDims("a3+", "landscape");
    expect(Math.round(w)).toBe(Math.round(mm(480)));
    expect(Math.round(h)).toBe(Math.round(mm(320)));
    const spec: PrintSpec = { ...DEFAULT_SPEC, mode: "step", sheet: { ...DEFAULT_SPEC.sheet, size: "A3+" }, marginMm: 10, gutterXMm: 0, gutterYMm: 0, bleed: { mm: 0, generate: "none" } };
    const plan = planJob(spec, [{ w: mm(90), h: mm(55), bleed: 0 }]);
    expect(plan.warnings).not.toContain("overflow");
    expect(plan.summary.slots).toBeGreaterThanOrEqual(24); // 90×55 business cards
  });
  it("resolves paper orientation", () => {
    const a4 = paperDims("A4", "landscape");
    expect(a4.w).toBeGreaterThan(a4.h);
  });
});

describe("rotation mapping", () => {
  it("round-trips rects through every page rotation", () => {
    const r = { x: 10, y: 20, w: 30, h: 40 };
    for (const rot of [0, 90, 180, 270] as const) {
      expect(toUnrotated(toDisplayed(r, rot, 200, 300), rot, 200, 300)).toEqual(r);
    }
  });
});

describe("planner", () => {
  it("does not report overflow when the grid turns cells to fit (4R prints on A4)", () => {
    const spec: PrintSpec = { ...DEFAULT_SPEC, mode: "nup", marginMm: 4, gutterXMm: 3, gutterYMm: 3, bleed: { mm: 0, generate: "none" }, marks: { ...DEFAULT_SPEC.marks, crop: false } };
    const pg: SrcPage = { w: 288, h: 432, bleed: 0 };
    const plan = planJob(spec, [pg, pg]);
    expect(plan.warnings).not.toContain("overflow");
    expect(plan.summary.slots).toBe(2);
    expect(plan.sheets[0].placements.every((p) => p.rotate === 90 || p.rotate === 270)).toBe(true);
  });

  it("auto-fits ten 85x55 business cards on A4 with 5 mm margin and no gutter", () => {
    const plan = planJob(spec({ mode: "step", gutterXMm: 0, gutterYMm: 0, bleed: { mm: 0, generate: "none" }, marks: { ...DEFAULT_SPEC.marks, crop: false } }), [card]);
    expect(plan.summary.slots).toBe(10);
    expect(plan.sheets).toHaveLength(1);
    expect(plan.sheets[0].placements.every((p) => p.src === 0)).toBe(true);
  });

  it("orders saddle-stitch pages for 8 pages", () => {
    expect(saddleOrder(8)).toEqual([
      [7, 0, 1, 6],
      [5, 2, 3, 4],
    ]);
  });

  it("pads a 6-page booklet to 8 and keeps pages abutting at the spine", () => {
    const a5: SrcPage = { w: mm(148), h: mm(210), bleed: 0 };
    const plan = planJob(spec({ mode: "booklet", sheet: { ...DEFAULT_SPEC.sheet, size: "auto" }, bleed: { mm: 3, generate: "none" } }), Array(6).fill(a5));
    expect(plan.sheets).toHaveLength(4); // 2 sheets x front/back
    expect(plan.warnings).toContain("padded-blanks");
    const [left, right] = plan.sheets[0].placements;
    expect(near(left.trim.x + left.trim.w, right.trim.x)).toBe(true);
    // No bleed on the spine side: left dest ends exactly at the spine.
    expect(near(left.dest.x + left.dest.w, right.trim.x)).toBe(true);
    // Front of sheet 1: last page on the left (blank 8), page 1 on the right.
    expect(left.src).toBe(-1);
    expect(right.src).toBe(0);
  });

  it("applies creep by moving content toward the spine on inner sheets", () => {
    const a5: SrcPage = { w: mm(148), h: mm(210), bleed: 0 };
    const plan = planJob(
      spec({ mode: "booklet", sheet: { ...DEFAULT_SPEC.sheet, size: "auto" }, bleed: { mm: 0, generate: "none" }, booklet: { binding: "left", creepMm: 0.5, signature: 0 } }),
      Array(8).fill(a5)
    );
    const outer = plan.sheets[0].placements[1];
    const inner = plan.sheets[2].placements[1];
    expect(outer.srcRect.x).toBe(0);
    expect(near(inner.srcRect.x, mm(0.5))).toBe(true);
  });

  it("tiles an A3 poster across A4 sheets with overlap", () => {
    const a3: SrcPage = { w: mm(297), h: mm(420), bleed: 0 };
    const plan = planJob(
      spec({ mode: "tile", sheet: { ...DEFAULT_SPEC.sheet, size: "A4", orientation: "portrait" }, marginMm: 5, tile: { scalePct: 100, overlapMm: 10, labels: true }, marks: { ...DEFAULT_SPEC.marks, crop: false } }),
      [a3]
    );
    expect(plan.summary.cols).toBe(2);
    expect(plan.summary.rows).toBe(2);
    expect(plan.sheets).toHaveLength(4);
    expect(plan.sheets[0].placements[0].label).toBe("A1");
    expect(plan.sheets[0].marks.some((m) => m.kind === "line" && m.role === "glue")).toBe(true);
  });

  it("places crop marks outside the bleed at every cut line", () => {
    const plan = planJob(spec({ mode: "single", sheet: { ...DEFAULT_SPEC.sheet, size: "auto" }, bleed: { mm: 3, generate: "none" } }), [card]);
    const sheet = plan.sheets[0];
    const t = sheet.trimBox!;
    const crops = sheet.marks.filter((m) => m.kind === "line" && m.role === "crop");
    expect(crops).toHaveLength(8);
    for (const m of crops) {
      if (m.kind !== "line") continue;
      const vertical = m.x1 === m.x2;
      if (vertical) {
        expect([t.x, t.x + t.w].some((x) => near(x, m.x1))).toBe(true);
        expect(Math.min(Math.abs(m.y1 - t.y), Math.abs(m.y1 - (t.y + t.h)))).toBeGreaterThanOrEqual(mm(3) - 0.01);
      }
    }
  });

  it("computes roll-fold panels with the inner panel compensated", () => {
    const f = foldPositions(spec({ fold: { ...DEFAULT_SPEC.fold, preset: "trifold", compensateMm: 2 } }), mm(297), mm(210));
    expect(f.xs).toHaveLength(2);
    expect(near(mm(297) - f.xs[1], f.xs[0] - mm(2), 0.01)).toBe(true);
  });

  it("mirrors back-side slots for work-and-turn", () => {
    const plan = planJob(spec({ mode: "step", duplex: "turn", bleed: { mm: 0, generate: "none" } }), [card, card]);
    const [front, back] = plan.sheets;
    expect(back.side).toBe("back");
    const f0 = front.placements[0].trim;
    const b0 = back.placements[0].trim;
    expect(near(b0.x, front.w - f0.x - f0.w)).toBe(true);
    expect(near(b0.y, f0.y)).toBe(true);
  });

  it("cut & stack keeps the stack in reading order after the cut", () => {
    const pages = Array.from({ length: 20 }, () => card);
    const plan = planJob(spec({ mode: "cutstack", gutterXMm: 0, gutterYMm: 0, bleed: { mm: 0, generate: "none" }, marks: { ...DEFAULT_SPEC.marks, crop: false } }), pages);
    expect(plan.summary.slots).toBe(10);
    expect(plan.sheets).toHaveLength(2);
    // Slot 0 holds pages 0 then 1; slot 1 holds 2 then 3.
    expect(plan.sheets[0].placements.slice(0, 2).map((p) => p.src)).toEqual([0, 2]);
    expect(plan.sheets[1].placements.slice(0, 2).map((p) => p.src)).toEqual([1, 3]);
  });
});

describe("renderer", () => {
  it("renders a 2-up booklet with the right sheet size and page count", async () => {
    const prepared = await prepareSources([{ name: "a5.pdf", bytes: await samplePdf(8) }], { bleed: { mm: 0, generate: "none" } });
    const plan = planJob(spec({ mode: "booklet", sheet: { ...DEFAULT_SPEC.sheet, size: "A4" }, scaling: "fit", marginMm: 0, marks: { ...DEFAULT_SPEC.marks, crop: false }, bleed: { mm: 0, generate: "none" } }), prepared.pages);
    const out = await PDFDocument.load(await renderPlan(plan, prepared.doc));
    expect(out.getPageCount()).toBe(4);
    const { width, height } = out.getPage(0).getSize();
    expect(near(width, mm(297), 0.5)).toBe(true);
    expect(near(height, mm(210), 0.5)).toBe(true);
  });

  it("writes TrimBox and a 3 mm BleedBox for single-up with marks", async () => {
    const prepared = await prepareSources([{ name: "c.pdf", bytes: await samplePdf(1, 85, 55) }], { bleed: { mm: 3, generate: "mirror" } });
    expect(near(prepared.pages[0].bleed, mm(3), 0.05)).toBe(true);
    const plan = planJob(spec({ mode: "single", sheet: { ...DEFAULT_SPEC.sheet, size: "auto" }, bleed: { mm: 3, generate: "mirror" } }), prepared.pages);
    const out = await PDFDocument.load(await renderPlan(plan, prepared.doc));
    const page = out.getPage(0);
    const trim = page.getTrimBox();
    const bleed = page.getBleedBox();
    expect(near(trim.width, mm(85), 0.05)).toBe(true);
    expect(near(trim.x - bleed.x, mm(3), 0.05)).toBe(true);
    expect(near(bleed.width - trim.width, mm(6), 0.05)).toBe(true);
  });

  it("describes rotated source pages in displayed orientation", async () => {
    const prepared = await prepareSources([{ name: "r.pdf", bytes: await samplePdf(1, 210, 297, 90) }], { bleed: { mm: 0, generate: "none" } });
    expect(prepared.pages[0].w).toBeGreaterThan(prepared.pages[0].h);
  });
});

describe("pipeline print step", () => {
  it("imposes a booklet inside the browser pipeline", async () => {
    const { runPipelineInBrowser } = await import("@/lib/client-engines/pipelineClient");
    const file = new File([(await samplePdf(4)).slice().buffer], "zine.pdf", { type: "application/pdf" });
    const res = await runPipelineInBrowser([file], [{ id: "s1", operation: "print_impose", params: { task: "booklet", sheet: "A4", bleed_mm: 0, crop_marks: false } }]);
    const out = await PDFDocument.load(await res.blob.arrayBuffer());
    expect(out.getPageCount()).toBe(2); // 4 pages -> 1 sheet front + back
    expect(res.filename).toMatch(/booklet\.pdf$/);
  });
});

describe("output folder naming", () => {
  it("sanitises names and avoids collisions", async () => {
    const { safeFileName, nextFreeName } = await import("@/lib/platform/outputFolder");
    expect(safeFileName("../a/b:c?.pdf")).toBe("_a_b_c_.pdf");
    expect(safeFileName("...")).toBe("formaknot_output");
    const taken = new Set(["a.pdf", "a (1).pdf"]);
    expect(nextFreeName("a.pdf", (n) => taken.has(n))).toBe("a (2).pdf");
    expect(nextFreeName("README", (n) => n === "README")).toBe("README (1)");
  });
});

describe("print production+", () => {
  it("estimates CMYK with grey replacement and reports total ink", async () => {
    const { rgbToCmyk, separate } = await import("@/lib/kit/prepress");
    expect(rgbToCmyk(255, 255, 255)).toEqual([0, 0, 0, 0]);
    expect(rgbToCmyk(0, 0, 0, 1)).toEqual([0, 0, 0, 1]);
    const [c, m, y, k] = rgbToCmyk(0, 0, 0, 0.6);
    expect(c + m + y + k).toBeGreaterThan(1.9); // rich black under 60% GCR
    const px = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]);
    const { stats } = separate(px, 150);
    expect(stats.maxTac).toBeGreaterThan(150);
    expect(stats.overLimitShare).toBe(0.5);
  });

  it("draws die-cut lines in a CutContour separation", async () => {
    const prepared = await prepareSources([{ name: "s.pdf", bytes: await samplePdf(1, 50, 50) }], { bleed: { mm: 0, generate: "none" } });
    const plan = planJob(spec({ mode: "step", sheet: { ...DEFAULT_SPEC.sheet, size: "A4" }, bleed: { mm: 0, generate: "none" }, cut: { shape: "ellipse", offsetMm: 0, radiusMm: 3 } }), prepared.pages);
    expect(plan.sheets[0].marks.filter((m) => m.kind === "cut").length).toBe(plan.summary.slots);
    const out = await PDFDocument.load(await renderPlan(plan, prepared.doc));
    const { PDFArray } = await import("pdf-lib");
    const seps = out.context
      .enumerateIndirectObjects()
      .map(([, o]) => o)
      .flatMap((o) => (o instanceof PDFArray && o.size() >= 3 ? [o.asArray().slice(0, 3).map(String).join(" ")] : []));
    expect(seps).toContain("/Separation /CutContour /DeviceCMYK");
  });

  it("captions each cell with its page name", () => {
    const pages = [card, card];
    const plan = planJob(spec({ mode: "nup", cols: 2, rows: 1, scaling: "fit", captions: true, bleed: { mm: 0, generate: "none" } }), pages, "x", ["a.pdf p1", "a.pdf p2"]);
    const texts = plan.sheets[0].marks.filter((m) => m.kind === "text").map((m) => (m.kind === "text" ? m.text : ""));
    expect(texts).toEqual(expect.arrayContaining(["a.pdf p1", "a.pdf p2"]));
  });

  it("writes a readable report PDF", async () => {
    const { reportPdf } = await import("@/lib/kit/prepress");
    const blob = await reportPdf("Preflight report · test.pdf", [
      { text: "Ready to print", tone: "ok" },
      { heading: "Pages" },
      { widths: [100, 100], table: [["Page", "Trim"], ...Array.from({ length: 80 }, (_, i) => [String(i + 1), "210 × 297"])] },
    ]);
    const doc = await PDFDocument.load(await blob.arrayBuffer());
    expect(doc.getPageCount()).toBeGreaterThan(1);
  });
});

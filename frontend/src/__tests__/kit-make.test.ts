import { describe, expect, it } from "vitest";
import jsQR from "jsqr";
import QRCode from "qrcode";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { code128Values, code128Widths, ean13CheckDigit, ean13Modules, fillRow, monthGrid, parseCsv, weekdayNames } from "@/lib/make/codes";
import {
  LABEL_TEMPLATES,
  calendarPdf,
  codeSvg,
  labelSlots,
  labelsPdf,
  paperPdf,
  qrGeometry,
  vcardPayload,
  whatsappPayload,
  wifiPayload,
  type CodeGeometry,
  type PaperStyle,
} from "@/lib/make/sheets";
import { calendarPlanner, labelsEnvelopes, mailMerge, paperGenerator, parseMergeFields, qrBarcode } from "@/lib/kit/make";
import { KitError, defaultParams, type KitContext, type KitTool } from "@/lib/kit/types";
import { encodable, hexColor } from "@/lib/kit/pdfKit";
import { mm } from "@/lib/print/units";

const ctx: KitContext = { locale: "en", onProgress: () => undefined, worker: null };
const run = (kit: KitTool, patch: Record<string, unknown> = {}, files: File[] = []) => kit.run(files, { ...defaultParams(kit), ...patch }, ctx);
const load = async (blob: Blob) => PDFDocument.load(await blob.arrayBuffer());

/** Rasterise code geometry (module units) to RGBA for decoding. */
function raster(g: CodeGeometry, px = 4) {
  const w = g.w * px;
  const h = g.h * px;
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (const r of g.rects)
    for (let y = r.y * px; y < (r.y + r.h) * px; y++)
      for (let x = r.x * px; x < (r.x + r.w) * px; x++) data.fill(0, (y * w + x) * 4, (y * w + x) * 4 + 3);
  return { data, w, h };
}

describe("barcodes", () => {
  it("encodes digit runs in Code 128 set C with the right check symbol", () => {
    expect(code128Values("123456")).toEqual([105, 12, 34, 56, (105 + 12 + 34 * 2 + 56 * 3) % 103, 106]);
    const v = code128Values("AB12345");
    // B start, A, B, switch to C for 1234, back to B for the odd 5.
    expect(v.slice(0, 7)).toEqual([104, 33, 34, 99, 12, 34, 100]);
    expect(v[7]).toBe("5".charCodeAt(0) - 32);
    const sum = v.slice(0, -2).reduce((s, x, i) => s + x * (i === 0 ? 1 : i), 0) % 103;
    expect(v[v.length - 2]).toBe(sum);
    // 11 modules per symbol, 13 for the stop.
    expect(code128Widths("AB12345").reduce((a, b) => a + b, 0)).toBe((v.length - 1) * 11 + 13);
    expect(() => code128Values("é")).toThrow();
  });

  it("computes and verifies EAN-13 check digits", () => {
    expect(ean13CheckDigit("400638133393")).toBe(1);
    const { modules, digits } = ean13Modules("400638133393");
    expect(digits).toBe("4006381333931");
    expect(modules).toHaveLength(95);
    expect(modules.startsWith("101") && modules.endsWith("101") && modules.slice(45, 50) === "01010").toBe(true);
    expect(() => ean13Modules("4006381333932")).toThrow(/check digit should be 1/);
  });

  it("builds QR geometry that decodes back to the payload", () => {
    const payload = wifiPayload("Rumah;Kita", "p@ss:word", "WPA");
    expect(payload).toBe("WIFI:T:WPA;S:Rumah\\;Kita;P:p@ss\\:word;;");
    const g = qrGeometry(QRCode.create(payload, { errorCorrectionLevel: "M" }).modules);
    const { data, w, h } = raster(g);
    expect(jsQR(data, w, h)?.data).toBe(payload);
    const svg = codeSvg(g, 0.5, "#000000", "#ffffff");
    expect(svg).toContain('viewBox="0 0');
    expect(svg.match(/<rect /g)!.length).toBe(g.rects.length + 1);
  });

  it("formats WhatsApp and contact payloads", () => {
    expect(whatsappPayload("0812-3456-789", "Halo kak")).toBe("https://wa.me/628123456789?text=Halo%20kak");
    const v = vcardPayload({ name: "Ayu, Lestari", phone: "+62 812 000", email: "ayu@example.com" });
    expect(v).toContain("FN:Ayu\\, Lestari");
    expect(v).toContain("TEL;TYPE=CELL:+62812000");
  });
});

describe("csv and calendar helpers", () => {
  it("parses quoted CSV with semicolons and a BOM", () => {
    const { headers, rows } = parseCsv('﻿Name;Address\r\n"Lestari; Ayu";"Jl. ""Melati"" 12"\r\n\r\nBudi;Surabaya\n');
    expect(headers).toEqual(["Name", "Address"]);
    expect(rows).toEqual([
      { Name: "Lestari; Ayu", Address: 'Jl. "Melati" 12' },
      { Name: "Budi", Address: "Surabaya" },
    ]);
    expect(fillRow("{name} – {ADDRESS} {Missing}", rows[1])).toBe("Budi – Surabaya {Missing}");
  });

  it("lays out leap-year months for either week start", () => {
    const mon = monthGrid(2024, 1, 1);
    expect(mon[0].slice(0, 4)).toEqual([null, null, null, 1]); // 1 Feb 2024 was a Thursday
    expect(mon.flat().filter(Boolean)).toHaveLength(29);
    expect(monthGrid(2024, 1, 0)[0][4]).toBe(1);
    expect(monthGrid(2023, 1, 1).flat().filter(Boolean)).toHaveLength(28);
    expect(weekdayNames("en", 1)[0]).toMatch(/^Mon/);
    expect(weekdayNames("id", 0)[0]).toMatch(/^Min/);
  });
});

describe("make generators", () => {
  it("draws every paper style at the chosen size", async () => {
    const styles: PaperStyle[] = ["graph", "dot", "lined", "isometric", "hex", "music", "handwriting", "calligraphy", "cornell"];
    for (const style of styles) {
      const doc = await paperPdf({ style, paper: "A5", orientation: "landscape", spacingMm: 5, marginMm: 8, color: hexColor("#7d8fb0"), weightPt: 0.3, majorEvery: 5, marginLine: true, pages: 2 });
      expect(doc.getPageCount()).toBe(2);
      const { width, height } = doc.getPage(0).getSize();
      expect(Math.round(width)).toBe(Math.round(mm(210)));
      expect(Math.round(height)).toBe(Math.round(mm(148)));
      const bytes = await doc.save();
      expect(bytes.length).toBeGreaterThan(800);
    }
    const [out] = await run(paperGenerator, { style: "dot", pages: 3 });
    expect((await load(out.blob)).getPageCount()).toBe(3);
  });

  it("makes month, year, weekly, habit and checklist pages", async () => {
    const base = { year: 2027, month: 0, months: 12, weekStart: 1 as const, locale: "id" as const, paper: "A4", accent: hexColor("#2f4fd8"), title: "", items: [], rows: 4 };
    expect((await calendarPdf({ ...base, kind: "month" })).getPageCount()).toBe(12);
    expect((await calendarPdf({ ...base, kind: "year" })).getPageCount()).toBe(1);
    expect((await calendarPdf({ ...base, kind: "weekly" })).getPageCount()).toBe(4);
    expect((await calendarPdf({ ...base, kind: "habit", months: 2, items: ["Minum air", "Olahraga"] })).getPageCount()).toBe(2);
    expect((await calendarPdf({ ...base, kind: "checklist", items: ["Tiket", "Paspor"] })).getPageCount()).toBe(1);
    const monthPage = (await calendarPdf({ ...base, kind: "month", months: 1 })).getPage(0).getSize();
    expect(monthPage.width).toBeGreaterThan(monthPage.height);
    const [out] = await run(calendarPlanner, { kind: "month", months: 3 });
    expect((await load(out.blob)).getPageCount()).toBe(3);
  });

  it("places labels on the template grid, honouring start position and copies", async () => {
    const t = LABEL_TEMPLATES.find((l) => l.id === "a4-21")!;
    const { W, H, slots } = labelSlots(t);
    expect(slots).toHaveLength(21);
    // Last column ends inside the sheet; bottom row sits at the template's bottom margin.
    expect(slots[2].x + slots[2].w).toBeLessThanOrEqual(W);
    expect(Math.abs(slots[20].y - (H - mm(t.top + 7 * t.h)))).toBeLessThan(0.01);
    for (const tpl of LABEL_TEMPLATES) {
      const s = labelSlots(tpl);
      for (const r of s.slots) expect(r.x >= 0 && r.y >= 0 && r.x + r.w <= s.W + 0.5 && r.y + r.h <= s.H + 0.5).toBe(true);
    }
    const doc = await labelsPdf({ template: t, labels: Array(25).fill("A\nB"), startAt: 5, maxSize: 12, align: "left", bold: false, outline: true }, (_f, s) => s);
    const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
    expect(encodable(font, "Jl. Melati\nBandung ✓")).toBe("Jl. Melati\nBandung ?");
    expect(doc.getPageCount()).toBe(2);

    const [two] = await run(labelsEnvelopes, { copies: 11 });
    expect(two.note).toBe("22 labels on 2 sheets");
    const [full] = await run(labelsEnvelopes, { fill: true });
    expect(full.note).toBe("21 labels on 1 sheets");
    const [env] = await run(labelsEnvelopes, { what: "envelopes", envelope: "C5", sender: "FormaKnot\nBandung" });
    const envDoc = await load(env.blob);
    expect(envDoc.getPageCount()).toBe(2);
    expect(Math.round(envDoc.getPage(0).getWidth())).toBe(Math.round(mm(229)));
    await expect(run(labelsEnvelopes, { text: "   " })).rejects.toBeInstanceOf(KitError);
  });

  it("reads labels from a CSV through the row layout", async () => {
    const csv = new File(["Name,Address,City,Postcode\nAyu,Jl. Melati 12,Bandung,40115\nBudi,Jl. Kenanga 4,Surabaya,60111\nCitra,Jl. Mawar 1,Medan,20111\n"], "list.csv", { type: "text/csv" });
    const [out] = await run(labelsEnvelopes, { data: csv });
    expect(out.note).toBe("3 labels on 1 sheets");
  });

  it("makes QR and barcode PDFs and SVGs, and rejects bad input", async () => {
    const [pdf] = await run(qrBarcode, { text: "https://example.com/menu", caption: "Scan the menu", output: "pdf" });
    const page = (await load(pdf.blob)).getPage(0);
    expect(page.getWidth()).toBeGreaterThan(mm(40));
    const [svg] = await run(qrBarcode, { type: "code128", output: "svg" });
    expect(svg.filename).toBe("code128_FK-0001.svg");
    expect(await svg.blob.text()).toContain(">FK-0001<");
    const [ean] = await run(qrBarcode, { type: "ean13", output: "svg" });
    expect(await ean.blob.text()).toContain('width="');
    await expect(run(qrBarcode, { type: "ean13", ean: "8999999000012" })).rejects.toThrow(/check digit/);
    await expect(run(qrBarcode, { content: "wifi" })).rejects.toBeInstanceOf(KitError);
    const [sheet] = await run(qrBarcode, { output: "sheet", width: 30 });
    expect(sheet.note).toMatch(/^\d+ codes per sheet$/);
    expect(Number(sheet.note!.split(" ")[0])).toBeGreaterThanOrEqual(30);
  });

  it("merges rows onto a PDF background, merged or one file per row", async () => {
    expect(parseMergeFields("50%, 40%, 28, center, bold, #112233 | {Name}\n# note\n20, 30mm, left, serif | {City}")).toEqual([
      { x: 50, y: 40, xPct: true, yPct: true, size: 28, align: "center", bold: true, family: "sans", color: "#112233", template: "{Name}" },
      { x: 20, y: 30, xPct: false, yPct: false, size: 14, align: "left", bold: false, family: "serif", color: "#1a1a1a", template: "{City}" },
    ]);
    expect(() => parseMergeFields("50%, 40% {Name}")).toThrow(/Line 1/);

    const bg = await PDFDocument.create();
    const p = bg.addPage([842, 595]);
    p.drawText("CERTIFICATE", { x: 300, y: 500, size: 30, font: await bg.embedFont(StandardFonts.Helvetica) });
    const file = new File([(await bg.save()).slice().buffer], "certificate.pdf", { type: "application/pdf" });
    const [merged] = await run(mailMerge, {}, [file]);
    const doc = await load(merged.blob);
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getPage(1).getWidth()).toBe(842);
    const separate = await run(mailMerge, { output: "separate", rows: "Name\nAyu\nAyu\nBudi/Santoso" }, [file]);
    expect(separate.map((o) => o.filename)).toEqual(["Ayu.pdf", "Ayu (2).pdf", "Budi Santoso.pdf"]);
  });
});

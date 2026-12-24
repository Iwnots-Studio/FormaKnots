import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  buildTextRuns,
  classifyFont,
  findUnsupportedChars,
  pickBackgroundAndInk,
  runBox,
  sanitizeForCharset,
  type PdfTextEdit,
  type RawTextItem,
} from "@/lib/pdf-edit/textRuns";
import { applyTextEditsToPdfBytes } from "@/lib/pdf-edit/applyTextEdits";

const item = (str: string, x: number, y: number, width: number, size = 12, fontName = "f1", extra: Partial<RawTextItem> = {}): RawTextItem => ({
  str,
  transform: [size, 0, 0, size, x, y],
  width,
  height: size,
  fontName,
  ...extra,
});

describe("classifyFont", () => {
  it("reads family and weight from PostScript names", () => {
    expect(classifyFont("ABCDEF+Arial-BoldMT", "sans-serif")).toEqual({ family: "sans", bold: true, italic: false });
    expect(classifyFont("TimesNewRomanPS-ItalicMT", "serif")).toEqual({ family: "serif", bold: false, italic: true });
    expect(classifyFont("CourierNewPSMT", "monospace").family).toBe("mono");
    expect(classifyFont("OpenSans-Regular", "sans-serif").family).toBe("sans");
  });

  it("falls back to the generic CSS family when the name is unknown", () => {
    expect(classifyFont(undefined, "serif").family).toBe("serif");
    expect(classifyFont(undefined, "monospace").family).toBe("mono");
    expect(classifyFont(undefined, undefined).family).toBe("sans");
  });
});

describe("buildTextRuns", () => {
  it("merges items on one baseline and inserts a space across a visible gap", () => {
    const runs = buildTextRuns(1, [item("Hello", 72, 700, 30), item("World", 106, 700, 32, 12, "f1", { hasEOL: true })], {});
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ id: "1:0", pageNum: 1, text: "Hello World", x: 72, baseline: 700, fontSize: 12 });
    expect(runs[0].width).toBeCloseTo(66);
  });

  it("splits on new lines, large gaps and font changes", () => {
    const runs = buildTextRuns(2, [
      item("Line one", 72, 700, 50),
      item("Line two", 72, 680, 50),
      item("Far column", 300, 680, 60),
      item("Bold", 365, 680, 25, 12, "f2"),
    ], {});
    expect(runs.map((r) => r.text)).toEqual(["Line one", "Line two", "Far column", "Bold"]);
    expect(runs.map((r) => r.id)).toEqual(["2:0", "2:1", "2:2", "2:3"]);
  });

  it("skips rotated text and whitespace-only items", () => {
    const rotated: RawTextItem = { str: "Side", transform: [0, 12, -12, 0, 50, 50], width: 20, height: 12, fontName: "f1" };
    const runs = buildTextRuns(1, [rotated, item("   ", 72, 700, 10), item("Kept", 72, 650, 24)], {});
    expect(runs.map((r) => r.text)).toEqual(["Kept"]);
  });

  it("uses ascent and descent from styles, with safe defaults", () => {
    const [styled] = buildTextRuns(1, [item("A", 0, 100, 8)], { f1: { fontFamily: "serif", ascent: 0.9, descent: -0.25 } });
    expect(styled).toMatchObject({ ascent: 0.9, descent: -0.25, family: "serif" });
    const [plain] = buildTextRuns(1, [item("A", 0, 100, 8)], {});
    expect(plain).toMatchObject({ ascent: 0.8, descent: -0.2 });
    expect(runBox(plain)).toEqual([0, 100 - 0.2 * 12, 8, 100 + 0.8 * 12]);
  });
});

describe("character support", () => {
  it("flags characters outside WinAnsi", () => {
    expect(findUnsupportedChars("Harga Rp 10.000 — “oke” €")).toEqual([]);
    expect(findUnsupportedChars("Ω 漢字 Ω")).toEqual(["Ω", "漢", "字"]);
  });

  it("drops unsupported characters and flattens line breaks", () => {
    const supported = new Set([..."abc "].map((c) => c.codePointAt(0) as number));
    expect(sanitizeForCharset("a\nb漢c", supported)).toBe("a bc");
  });
});

describe("pickBackgroundAndInk", () => {
  const px = (r: number, g: number, b: number, n: number) => Array.from({ length: n }, () => [r, g, b, 255]).flat();

  it("takes the dominant border colour as background and the most distinct inner pixel as ink", () => {
    const border = [...px(250, 245, 230, 40), ...px(0, 0, 0, 3)];
    const inner = [...px(250, 245, 230, 30), ...px(120, 120, 120, 4), ...px(200, 20, 30, 6)];
    expect(pickBackgroundAndInk(border, inner)).toEqual({ bgHex: "#FAF5E6", inkHex: "#C8141E" });
  });

  it("falls back to a contrasting ink when nothing stands out", () => {
    expect(pickBackgroundAndInk(px(255, 255, 255, 10), px(250, 250, 250, 10)).inkHex).toBe("#000000");
    expect(pickBackgroundAndInk(px(10, 10, 10, 10), px(12, 12, 12, 10)).inkHex).toBe("#FFFFFF");
  });
});

async function makePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([400, 300]);
  page.drawText("Invoice total: 100", { x: 50, y: 200, size: 14, font, color: rgb(0, 0, 0) });
  doc.addPage([400, 300]);
  return doc.save();
}

const baseEdit = (over: Partial<PdfTextEdit> = {}): PdfTextEdit => ({
  id: "1:0",
  pageNum: 1,
  text: "Invoice total: 100",
  x: 50,
  baseline: 200,
  width: 120,
  fontSize: 14,
  ascent: 0.8,
  descent: -0.2,
  family: "sans",
  bold: false,
  italic: false,
  newText: "Invoice total: 250",
  newFontSize: 14,
  colorHex: "#000000",
  bgHex: "#FFFFFF",
  ...over,
});

async function pageContent(bytes: Uint8Array, pageIdx: number): Promise<string> {
  const doc = await PDFDocument.load(bytes);
  const page = doc.getPage(pageIdx);
  const { PDFArray, PDFRawStream, PDFRef, decodePDFRawStream } = await import("pdf-lib");
  const contents = page.node.Contents();
  const refs = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
  let out = "";
  for (const ref of refs) {
    const obj = ref instanceof PDFRef ? doc.context.lookup(ref) : ref;
    if (obj instanceof PDFRawStream) out += new TextDecoder("latin1").decode(decodePDFRawStream(obj).decode()) + "\n";
  }
  return out;
}

describe("applyTextEditsToPdfBytes", () => {
  it("covers the old run and draws the new text on its baseline", async () => {
    const out = await applyTextEditsToPdfBytes(await makePdf(), [baseEdit()]);
    const doc = await PDFDocument.load(out);
    expect(doc.getPageCount()).toBe(2);

    const content = await pageContent(out, 0);
    // Existing content is isolated in q/Q before our drawing.
    expect(content.trimStart().startsWith("q")).toBe(true);
    // Background cover rectangle, then the replacement text at x=50, y=200.
    const newTextHex = Buffer.from("Invoice total: 250", "latin1").toString("hex").toUpperCase();
    const coverFill = content.indexOf("1 1 1 rg");
    const fillOp = content.indexOf("\nf\n", coverFill);
    const newText = content.indexOf(`<${newTextHex}> Tj`);
    expect(coverFill).toBeGreaterThan(-1);
    expect(fillOp).toBeGreaterThan(coverFill);
    expect(newText).toBeGreaterThan(fillOp);
    expect(content).toMatch(/1 0 0 1 50 200 Tm/);
  });

  it("leaves untouched pages alone and ignores out-of-range pages", async () => {
    const src = await makePdf();
    const out = await applyTextEditsToPdfBytes(src, [baseEdit({ pageNum: 9 })]);
    expect(await pageContent(out, 0)).toBe(await pageContent(src, 0));
    expect(await pageContent(out, 1)).toBe(await pageContent(src, 1));
  });

  it("only covers when the new text is empty or fully unsupported", async () => {
    const out = await applyTextEditsToPdfBytes(await makePdf(), [baseEdit({ newText: "漢字", bold: true })]);
    const content = await pageContent(out, 0);
    const drawn = content.split("\n").filter((l) => l.includes("Tj"));
    // Only the original "Invoice total: 100" Tj remains; nothing new is drawn.
    expect(drawn).toHaveLength(1);
  });
});

import { describe, expect, it } from "vitest";
import { PDFArray, PDFDocument, PDFName, StandardFonts, degrees } from "pdf-lib";
import {
  attachmentsPdf,
  backgroundPdf,
  bates,
  bookmarks,
  extractPages,
  flattenPdf,
  headerFooter,
  inkBounds,
  inkRatio,
  insertPages,
  listAttachments,
  parseOutlineList,
  pickHeadings,
  rotatePdf,
  sanitizePdf,
  stampPdf,
} from "@/lib/kit/acrobat";
import { defaultParams, type KitContext, type KitTool } from "@/lib/kit/types";
import { pageIndices } from "@/lib/kit/pdfKit";

const ctx: KitContext = { locale: "en", onProgress: () => undefined, worker: null };

async function pdfFile(name: string, labels: string[], opts: { rotate?: number; landscape?: boolean } = {}): Promise<File> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const label of labels) {
    const page = doc.addPage(opts.landscape ? [842, 595] : [595, 842]);
    page.drawText(label, { x: 60, y: 400, size: 24, font });
    if (opts.rotate) page.setRotation(degrees(opts.rotate));
  }
  return new File([(await doc.save()).slice().buffer], name, { type: "application/pdf" });
}

/** Page texts via pdf.js (legacy build runs in Node). */
async function texts(blob: Blob): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
  const out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const c = await (await doc.getPage(i)).getTextContent();
    out.push((c.items as { str: string }[]).map((x) => x.str).join(" "));
  }
  await doc.destroy();
  return out;
}

const run = (kit: KitTool, files: File[], over: Record<string, unknown> = {}) => kit.run(files, { ...defaultParams(kit), ...over }, ctx);

describe("page selection", () => {
  it("understands keywords and ranges", () => {
    expect(pageIndices("odd", 5)).toEqual([0, 2, 4]);
    expect(pageIndices("even", 5)).toEqual([1, 3]);
    expect(pageIndices("last", 5)).toEqual([4]);
    expect(pageIndices("2-3, 5", 5)).toEqual([1, 2, 4]);
    expect(() => pageIndices("9", 5)).toThrow();
  });
});

describe("headers, footers, Bates", () => {
  it("fills tokens on every page, upright on rotated pages too", async () => {
    const [out] = await run(headerFooter, [await pdfFile("report.pdf", ["A", "B", "C"], { rotate: 90 })], { hc: "{file}" });
    const t = await texts(out.blob);
    expect(t[0]).toContain("1 / 3");
    expect(t[2]).toContain("3 / 3");
    expect(t[1]).toContain("report");
  });

  it("continues Bates numbers across files", async () => {
    const outs = await run(bates, [await pdfFile("a.pdf", ["1", "2", "3"]), await pdfFile("b.pdf", ["4", "5"])]);
    expect(outs[1].filename).toBe("b_DOC-000004-DOC-000005.pdf");
    expect((await texts(outs[1].blob))[1]).toContain("DOC-000005");
  });
});

describe("bookmarks", () => {
  it("parses nesting from indentation", () => {
    const items = parseOutlineList("1 Cover\n2 Intro\n  3 Background\n    4 Detail\n5 End", 5);
    expect(items.map((i) => i.title)).toEqual(["Cover", "Intro", "End"]);
    expect(items[1].children[0].children[0]).toMatchObject({ title: "Detail", page: 3 });
  });

  it("writes an outline readers can open", async () => {
    const [out] = await run(bookmarks, [await pdfFile("book.pdf", ["1", "2", "3", "4", "5"])]);
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await out.blob.arrayBuffer()) }).promise;
    const outline = await doc.getOutline();
    expect(outline.map((o) => o.title)).toEqual(["Cover", "Introduction", "Results"]);
    expect(outline[1].items[0].title).toBe("Background");
    await doc.destroy();
  });

  it("picks the biggest lines as headings", () => {
    const h = pickHeadings([
      [
        { size: 24, text: "Chapter One" },
        { size: 11, text: "body text here" },
        { size: 11, text: "more body" },
      ],
      [{ size: 11, text: "body again" }],
    ]);
    expect(h).toEqual([{ title: "Chapter One", page: 0, children: [] }]);
  });
});

describe("page tools", () => {
  it("inserts another PDF after a page and replaces a range", async () => {
    const main = await pdfFile("main.pdf", ["M1", "M2", "M3"]);
    const extra = await pdfFile("x.pdf", ["X1", "X2"]);
    const [ins] = await run(insertPages, [main], { other: extra, after: 1 });
    expect((await texts(ins.blob)).map((s) => s.trim())).toEqual(["M1", "X1", "X2", "M2", "M3"]);
    const [rep] = await run(insertPages, [main], { other: extra, mode: "replace", range: "2-3" });
    expect((await texts(rep.blob)).map((s) => s.trim())).toEqual(["M1", "X1", "X2"]);
  });

  it("extracts, deletes and splits pages", async () => {
    const f = await pdfFile("p.pdf", ["P1", "P2", "P3", "P4"]);
    const [keep] = await run(extractPages, [f], { pages: "2-3" });
    expect((await texts(keep.blob)).map((s) => s.trim())).toEqual(["P2", "P3"]);
    const [del] = await run(extractPages, [f], { pages: "odd", mode: "delete" });
    expect((await texts(del.blob)).map((s) => s.trim())).toEqual(["P2", "P4"]);
    const split = await run(extractPages, [f], { pages: "1,4", separate: true });
    expect(split.map((o) => o.filename)).toEqual(["p_p1.pdf", "p_p4.pdf"]);
  });

  it("rotates only landscape pages when asked", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    doc.addPage([842, 595]);
    const f = new File([(await doc.save()).slice().buffer], "mix.pdf");
    const [out] = await run(rotatePdf, [f], { only: "landscape" });
    const res = await PDFDocument.load(await out.blob.arrayBuffer());
    expect(res.getPages().map((p) => p.getRotation().angle)).toEqual([0, 90]);
  });

  it("puts the background behind the content", async () => {
    const [out] = await run(backgroundPdf, [await pdfFile("bg.pdf", ["Text"])]);
    const doc = await PDFDocument.load(await out.blob.arrayBuffer());
    const contents = doc.getPage(0).node.Contents() as PDFArray;
    const first = contents.lookup(0);
    const { decodePDFRawStream } = await import("pdf-lib");
    const ops = new TextDecoder().decode(decodePDFRawStream(first as never).decode());
    // #fff6e5 fill comes first, i.e. before the page's own content.
    expect(ops).toMatch(/1 0\.9647\d* 0\.898\d* rg/);
    expect((await texts(out.blob))[0]).toContain("Text");
  });

  it("stamps on rotated pages without failing", async () => {
    const [out] = await run(stampPdf, [await pdfFile("s.pdf", ["Body"], { rotate: 270 })], { lang: "id" });
    expect((await texts(out.blob))[0]).toContain("DISETUJUI");
  });
});

describe("hygiene", () => {
  it("flattens form fields", async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([400, 400]);
    const field = doc.getForm().createTextField("name");
    field.setText("Siti");
    field.addToPage(page, { x: 50, y: 300, width: 200, height: 24 });
    const f = new File([(await doc.save()).slice().buffer], "form.pdf");
    const [out] = await run(flattenPdf, [f]);
    const res = await PDFDocument.load(await out.blob.arrayBuffer());
    expect(res.getForm().getFields()).toHaveLength(0);
    expect(out.note).toBe("1 fields flattened");
  });

  it("removes scripts, attachments and metadata", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([300, 300]);
    doc.setAuthor("Secret Author");
    await doc.attach(new TextEncoder().encode("hidden"), "notes.txt", { mimeType: "text/plain" });
    const js = doc.context.obj({ S: "JavaScript", JS: "app.alert('hi')" });
    doc.catalog.set(PDFName.of("OpenAction"), js);
    const f = new File([(await doc.save()).slice().buffer], "risky.pdf");
    const [out] = await run(sanitizePdf, [f]);
    const res = await PDFDocument.load(await out.blob.arrayBuffer());
    expect(res.catalog.has(PDFName.of("OpenAction"))).toBe(false);
    expect(listAttachments(res)).toHaveLength(0);
    expect(res.getAuthor()).toBeUndefined();
    expect(out.note).toMatch(/scripts/);
  });

  it("attaches files and gets them back unchanged", async () => {
    const pdf = await pdfFile("host.pdf", ["Host"]);
    const data = new File(["a,b\n1,2\n"], "table.csv", { type: "text/csv" });
    const [withAtt] = await run(attachmentsPdf, [pdf, data]);
    const back = await run(attachmentsPdf, [new File([await withAtt.blob.arrayBuffer()], "host.pdf")], { mode: "extract" });
    expect(back.map((o) => o.filename)).toEqual(["table.csv"]);
    expect(await back[0].blob.text()).toBe("a,b\n1,2\n");
  });
});

describe("pixel helpers", () => {
  it("measures ink and finds its bounds", () => {
    const w = 10;
    const h = 10;
    const px = new Uint8ClampedArray(w * h * 4).fill(255);
    const dot = (x: number, y: number) => px.set([0, 0, 0, 255], (y * w + x) * 4);
    dot(2, 3);
    dot(7, 6);
    expect(inkRatio(px)).toBeCloseTo(0.02);
    expect(inkBounds(px, w, h)).toEqual({ x0: 2, y0: 3, x1: 8, y1: 7 });
    expect(inkBounds(new Uint8ClampedArray(16).fill(255), 2, 2)).toBeNull();
  });
});

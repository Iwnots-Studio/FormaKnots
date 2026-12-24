import {
  PDFContentStream,
  PDFDocument,
  StandardFonts,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import { hexToRgb01, runBox, sanitizeForCharset, type PdfTextEdit } from "./textRuns";

function standardFontFor(edit: Pick<PdfTextEdit, "family" | "bold" | "italic">): StandardFonts {
  const { family, bold, italic } = edit;
  if (family === "serif") {
    if (bold && italic) return StandardFonts.TimesRomanBoldItalic;
    if (bold) return StandardFonts.TimesRomanBold;
    if (italic) return StandardFonts.TimesRomanItalic;
    return StandardFonts.TimesRoman;
  }
  if (family === "mono") {
    if (bold && italic) return StandardFonts.CourierBoldOblique;
    if (bold) return StandardFonts.CourierBold;
    if (italic) return StandardFonts.CourierOblique;
    return StandardFonts.Courier;
  }
  if (bold && italic) return StandardFonts.HelveticaBoldOblique;
  if (bold) return StandardFonts.HelveticaBold;
  if (italic) return StandardFonts.HelveticaOblique;
  return StandardFonts.Helvetica;
}

/**
 * Wrap the page's existing content in q/Q so a graphics state the original
 * content leaves behind (an un-restored transform, clip or colour) cannot
 * shift or hide what we draw afterwards.
 */
function isolateExistingContent(page: PDFPage): void {
  const node = page.node;
  node.normalize();
  const ctx = page.doc.context;
  const start = ctx.register(PDFContentStream.of(ctx.obj({}), [pushGraphicsState()]));
  const end = ctx.register(PDFContentStream.of(ctx.obj({}), [popGraphicsState()]));
  node.wrapContentStreams(start, end);
}

/**
 * Replace text in a PDF: cover each original run with its background colour,
 * then draw the new text on the same baseline with the closest standard font.
 *
 * The original glyphs are covered, not removed from the content stream; use
 * a permanent redaction to make old text unrecoverable.
 */
export async function applyTextEditsToPdfBytes(
  bytes: ArrayBuffer | Uint8Array,
  edits: PdfTextEdit[]
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes);
  if (edits.length === 0) return doc.save();

  const fonts = new Map<StandardFonts, PDFFont>();
  const charsets = new Map<StandardFonts, Set<number>>();
  const getFont = async (key: StandardFonts) => {
    let font = fonts.get(key);
    if (!font) {
      font = await doc.embedFont(key);
      fonts.set(key, font);
      charsets.set(key, new Set(font.getCharacterSet()));
    }
    return { font, charset: charsets.get(key) as Set<number> };
  };

  const pageCount = doc.getPageCount();
  const isolated = new Set<number>();

  for (const edit of edits) {
    if (edit.pageNum < 1 || edit.pageNum > pageCount) continue;
    const page = doc.getPage(edit.pageNum - 1);
    if (!isolated.has(edit.pageNum)) {
      isolateExistingContent(page);
      isolated.add(edit.pageNum);
    }

    const { font, charset } = await getFont(standardFontFor(edit));
    const text = sanitizeForCharset(edit.newText, charset);
    const size = Math.max(1, edit.newFontSize || edit.fontSize);
    const newWidth = text ? font.widthOfTextAtSize(text, size) : 0;

    const [x1, y1, x2, y2] = runBox(edit);
    const pad = Math.max(0.6, edit.fontSize * 0.08);
    // Cover both the old glyph box and the new one, in case the size changed.
    const newAscent = font.heightAtSize(size, { descender: false });
    const newDescent = font.heightAtSize(size) - newAscent;
    const coverTop = Math.max(y2, edit.baseline + newAscent);
    const coverBottom = Math.min(y1, edit.baseline - newDescent);
    const [br, bg, bb] = hexToRgb01(edit.bgHex);
    page.drawRectangle({
      x: x1 - pad,
      y: coverBottom - pad,
      width: Math.max(x2 - x1, newWidth) + pad * 2,
      height: coverTop - coverBottom + pad * 2,
      color: rgb(br, bg, bb),
      borderWidth: 0,
    });

    if (text) {
      const [r, g, b] = hexToRgb01(edit.colorHex);
      page.drawText(text, { x: edit.x, y: edit.baseline, size, font, color: rgb(r, g, b) });
    }
  }

  return doc.save();
}

/** Apply edits to a File and return a new File with the same name. */
export async function applyTextEditsToFile(file: File, edits: PdfTextEdit[]): Promise<File> {
  if (edits.length === 0) return file;
  const out = await applyTextEditsToPdfBytes(await file.arrayBuffer(), edits);
  return new File([new Uint8Array(out)], file.name, { type: "application/pdf" });
}

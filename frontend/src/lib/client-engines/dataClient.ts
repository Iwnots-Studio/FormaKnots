function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      out.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  out.push(current);
  return out;
}

function escapeCsvCell(val: unknown): string {
  const str = val === null || val === undefined ? "" : String(val);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function csvToJsonRecords(csvText: string): Array<Record<string, string>> {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  const headers = splitCsvLine(lines[0]).map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cols = splitCsvLine(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h || `col_${i}`] = (cols[i] ?? "").trim();
    });
    return obj;
  });
}

export function jsonToCsvText(jsonText: string): string {
  const parsed = JSON.parse(jsonText) as unknown;
  const rows: Array<Record<string, unknown>> = Array.isArray(parsed)
    ? (parsed as Array<Record<string, unknown>>)
    : parsed && typeof parsed === "object"
      ? [parsed as Record<string, unknown>]
      : [];
  if (rows.length === 0) throw new Error("JSON must be an object or array of objects.");

  const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const headerLine = headers.map(escapeCsvCell).join(",");
  const bodyLines = rows.map((r) => headers.map((h) => escapeCsvCell(r[h])).join(","));
  return [headerLine, ...bodyLines].join("\n");
}

export function recordsToMarkdownTable(rows: Array<Record<string, unknown>>): string {
  if (rows.length === 0) return "";
  const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const head = `| ${headers.join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map(
    (r) => `| ${headers.map((h) => String(r[h] ?? "").replace(/\|/g, "\\|")).join(" | ")} |`
  );
  return [head, sep, ...body].join("\n");
}

export async function convertTabularInBrowser(
  file: File,
  targetFormat: "json" | "csv" | "md"
): Promise<{ blob: Blob; filename: string }> {
  const raw = await file.text();
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  const stem = file.name.replace(/\.[^.]+$/, "");

  let records: Array<Record<string, unknown>> = [];
  if (ext === "csv") {
    records = csvToJsonRecords(raw);
  } else if (ext === "json") {
    const parsed = JSON.parse(raw) as unknown;
    records = Array.isArray(parsed)
      ? (parsed as Array<Record<string, unknown>>)
      : [parsed as Record<string, unknown>];
  } else {
    throw new Error("Browser tabular engine supports CSV and JSON inputs.");
  }

  if (targetFormat === "json") {
    const txt = JSON.stringify(records, null, 2);
    return { blob: new Blob([txt], { type: "application/json" }), filename: `${stem}.json` };
  }
  if (targetFormat === "csv") {
    const txt = jsonToCsvText(JSON.stringify(records));
    return { blob: new Blob([txt], { type: "text/csv" }), filename: `${stem}.csv` };
  }
  const md = recordsToMarkdownTable(records);
  return { blob: new Blob([md], { type: "text/markdown" }), filename: `${stem}.md` };
}

function wrapTextLines(
  text: string,
  maxChars: number
): string[] {
  const out: string[] = [];
  for (const rawLine of text.replace(/\r\n/g, "\n").split("\n")) {
    if (!rawLine.trim()) {
      out.push("");
      continue;
    }
    const words = rawLine.split(/\s+/);
    let current = "";
    for (const w of words) {
      if ((current + (current ? " " : "") + w).length > maxChars && current) {
        out.push(current);
        current = w;
      } else {
        current = current ? `${current} ${w}` : w;
      }
    }
    if (current) out.push(current);
  }
  return out.length > 0 ? out : [""];
}

export async function textDocumentToPdfInBrowser(
  file: File,
  options?: {
    pageSize?: "A4" | "Letter" | "Legal";
    orientation?: "portrait" | "landscape";
    marginMm?: number;
  }
): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const raw = await file.text();
  const ext = file.name.split(".").pop()?.toLowerCase() || "";

  let readable = raw;
  if (ext === "html" || ext === "htm") {
    const doc = new DOMParser().parseFromString(raw, "text/html");
    readable = doc.body?.innerText || doc.body?.textContent || raw;
  } else if (ext === "csv") {
    readable = recordsToMarkdownTable(csvToJsonRecords(raw)) || raw;
  } else if (ext === "json") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === "object") {
        readable = recordsToMarkdownTable(parsed as Array<Record<string, unknown>>) || JSON.stringify(parsed, null, 2);
      } else {
        readable = JSON.stringify(parsed, null, 2);
      }
    } catch {
      readable = raw;
    }
  } else if (ext === "md") {
    readable = raw.replace(/^#{1,6}\s+/gm, "").replace(/[*_`]/g, "");
  }

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setProducer("FormaKnot by IWNOTS");
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const dims: Record<string, [number, number]> = {
    A4: [595.28, 841.89],
    Letter: [612, 792],
    Legal: [612, 1008],
  };
  const [bw, bh] = dims[options?.pageSize || "A4"] || dims.A4;
  const isLand = options?.orientation === "landscape";
  const pw = isLand ? bh : bw;
  const ph = isLand ? bw : bh;
  const margin = (options?.marginMm ?? 15) * 2.83465;
  const fontSize = 10.5;
  const lineH = 15;
  const usableW = Math.max(120, pw - margin * 2);
  const maxChars = Math.max(30, Math.floor(usableW / (fontSize * 0.54)));

  const lines = wrapTextLines(readable, maxChars);
  let page = pdfDoc.addPage([pw, ph]);
  let cursorY = ph - margin - fontSize;

  for (const line of lines) {
    if (cursorY < margin + lineH) {
      page = pdfDoc.addPage([pw, ph]);
      cursorY = ph - margin - fontSize;
    }
    if (line.length > 0) {
      page.drawText(line, {
        x: margin,
        y: cursorY,
        size: fontSize,
        font,
        color: rgb(0.08, 0.1, 0.14),
      });
    }
    cursorY -= lineH;
  }

  const outBytes = await pdfDoc.save();
  return new Blob([new Uint8Array(outBytes)], { type: "application/pdf" });
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function parseHtmlFragment(raw: string): { bodyHtml: string; plainText: string } {
  if (typeof DOMParser !== "undefined") {
    const parsed = new DOMParser().parseFromString(raw, "text/html");
    return {
      bodyHtml: parsed.body?.innerHTML || raw,
      plainText: parsed.body?.textContent || raw,
    };
  }
  const bodyMatch = raw.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const bodyHtml = bodyMatch ? bodyMatch[1] : raw;
  const plainText = bodyHtml
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return { bodyHtml, plainText };
}

export async function ebookConvertInBrowser(
  file: File,
  targetFormat: string
): Promise<{ blob: Blob; filename: string; textPreview?: string }> {
  const JSZip = (await import("jszip")).default;
  const stem = file.name.replace(/\.[^.]+$/, "");
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  const target = targetFormat.toLowerCase();

  let plainText = "";
  let htmlBody = "";

  if (ext === "epub") {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const htmlEntries = Object.values(zip.files)
      .filter((f) => !f.dir && /\.(xhtml|html|htm)$/i.test(f.name) && !f.name.toLowerCase().includes("nav"))
      .sort((a, b) => a.name.localeCompare(b.name));

    const fragments: string[] = [];
    const textBlocks: string[] = [];
    for (const entry of htmlEntries) {
      const content = await entry.async("string");
      const parsed = parseHtmlFragment(content);
      fragments.push(parsed.bodyHtml);
      textBlocks.push(parsed.plainText.trim());
    }
    htmlBody = fragments.join("\n<hr/>\n");
    plainText = textBlocks.filter(Boolean).join("\n\n");
  } else {
    const raw = await file.text();
    if (ext === "html" || ext === "htm") {
      const parsed = parseHtmlFragment(raw);
      htmlBody = parsed.bodyHtml;
      plainText = parsed.plainText;
    } else {
      plainText = raw;
      htmlBody = raw
        .replace(/\r\n/g, "\n")
        .split(/\n{2,}/)
        .map((p) => `<p>${escapeXml(p).replace(/\n/g, "<br/>")}</p>`)
        .join("\n");
    }
  }

  if (target === "epub") {
    const zip = new JSZip();
    zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
    zip.file(
      "META-INF/container.xml",
      '<?xml version="1.0" encoding="UTF-8"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'
    );
    zip.file(
      "OEBPS/content.opf",
      `<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">urn:formaknot:${Date.now()}</dc:identifier><dc:title>${escapeXml(stem)}</dc:title><dc:language>en</dc:language></metadata><manifest><item id="ch1" href="chapter1.xhtml" media-type="application/xhtml+xml"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/></manifest><spine><itemref idref="ch1"/></spine></package>`
    );
    zip.file(
      "OEBPS/nav.xhtml",
      `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${escapeXml(stem)}</title></head><body><nav epub:type="toc"><ol><li><a href="chapter1.xhtml">${escapeXml(stem)}</a></li></ol></nav></body></html>`
    );
    zip.file(
      "OEBPS/chapter1.xhtml",
      `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>${escapeXml(stem)}</title></head><body><h1>${escapeXml(stem)}</h1>${htmlBody}</body></html>`
    );
    const out = await zip.generateAsync({ type: "blob", mimeType: "application/epub+zip" });
    return { blob: out, filename: `${stem}.epub` };
  }

  if (target === "pdf") {
    const tmpFile = new File([plainText], `${stem}.txt`, { type: "text/plain" });
    const pdfBlob = await textDocumentToPdfInBrowser(tmpFile);
    return { blob: pdfBlob, filename: `${stem}.pdf` };
  }

  if (target === "html") {
    const docHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeXml(stem)}</title></head><body>${htmlBody}</body></html>`;
    return {
      blob: new Blob([docHtml], { type: "text/html" }),
      filename: `${stem}.html`,
      textPreview: docHtml,
    };
  }

  const outExt = target === "md" ? "md" : "txt";
  return {
    blob: new Blob([plainText], { type: "text/plain" }),
    filename: `${stem}.${outExt}`,
    textPreview: plainText,
  };
}

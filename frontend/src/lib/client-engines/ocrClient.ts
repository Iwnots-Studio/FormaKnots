export async function runOcrInBrowser(
  file: File,
  language: "eng" | "ind" | "eng+ind",
  onProgress?: (pct: number) => void
): Promise<string> {
  const Tesseract = await import("tesseract.js");
  const isPdf = file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf";
  if (!isPdf) {
    const result = await Tesseract.recognize(file, language, {
      logger: (msg) => {
        if (msg.status === "recognizing text" && typeof msg.progress === "number" && onProgress) {
          onProgress(Math.round(msg.progress * 100));
        }
      },
    });
    return result.data.text;
  }

  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const maxPages = Math.min(doc.numPages, 25);
  const chunks: string[] = [];

  for (let p = 1; p <= maxPages; p += 1) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 2.0 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable.");
    await page.render({ canvasContext: ctx, viewport }).promise;
    const pageBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Page raster failed"))), "image/png");
    });
    const res = await Tesseract.recognize(pageBlob, language, {
      logger: (msg) => {
        if (msg.status === "recognizing text" && typeof msg.progress === "number" && onProgress) {
          const overall = ((p - 1 + msg.progress) / maxPages) * 100;
          onProgress(Math.min(99, Math.round(overall)));
        }
      },
    });
    chunks.push(`--- Page ${p} ---\n${res.data.text.trim()}`);
  }
  await doc.destroy();
  onProgress?.(100);
  return chunks.join("\n\n");
}

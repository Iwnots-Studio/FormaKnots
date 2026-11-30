export async function runOcrInBrowser(
  file: File,
  language: "eng" | "ind" | "eng+ind",
  onProgress?: (pct: number) => void
): Promise<string> {
  const Tesseract = await import("tesseract.js");
  const result = await Tesseract.recognize(file, language, {
    logger: (msg) => {
      if (msg.status === "recognizing text" && typeof msg.progress === "number" && onProgress) {
        onProgress(Math.round(msg.progress * 100));
      }
    },
  });
  return result.data.text;
}

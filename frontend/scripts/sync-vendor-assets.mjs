#!/usr/bin/env node
/**
 * Copies WASM engines and OCR language data from node_modules into public/vendor/
 * so every runtime (web, Tauri, Capacitor) works fully offline with zero CDN loads.
 * Runs on postinstall and before dev/build. Idempotent: skips files with identical size.
 */
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// Resolve via node_modules directly: some packages (e.g. @ffmpeg/core) do not export package.json.
function pkgDir(name) {
  const dir = join(root, "node_modules", ...name.split("/"));
  if (!existsSync(join(dir, "package.json"))) throw new Error(`missing ${name}`);
  return dir;
}

const ASSETS = [
  // ffmpeg.wasm core (UMD build loaded by /vendor/ffmpeg/ffmpeg.js)
  ["@ffmpeg/core", "dist/umd/ffmpeg-core.js", "vendor/ffmpeg/core/ffmpeg-core.js"],
  ["@ffmpeg/core", "dist/umd/ffmpeg-core.wasm", "vendor/ffmpeg/core/ffmpeg-core.wasm"],
  // tesseract.js worker + LSTM-only cores (Tesseract.recognize uses OEM 1 = LSTM_ONLY)
  ["tesseract.js", "dist/worker.min.js", "vendor/tesseract/worker.min.js"],
  ["tesseract.js-core", "tesseract-core-lstm.wasm.js", "vendor/tesseract/core/tesseract-core-lstm.wasm.js"],
  ["tesseract.js-core", "tesseract-core-simd-lstm.wasm.js", "vendor/tesseract/core/tesseract-core-simd-lstm.wasm.js"],
  // OCR language data (best_int = LSTM-only models)
  ["@tesseract.js-data/eng", "4.0.0_best_int/eng.traineddata.gz", "vendor/tesseract/lang/eng.traineddata.gz"],
  ["@tesseract.js-data/ind", "4.0.0_best_int/ind.traineddata.gz", "vendor/tesseract/lang/ind.traineddata.gz"],
];

let copied = 0;
for (const [pkg, rel, dest] of ASSETS) {
  let src;
  try {
    src = join(pkgDir(pkg), rel);
  } catch {
    console.error(`[vendor-assets] Missing package ${pkg}. Run npm install.`);
    process.exit(1);
  }
  if (!existsSync(src)) {
    console.error(`[vendor-assets] Missing file ${src}`);
    process.exit(1);
  }
  const out = join(root, "public", dest);
  if (existsSync(out) && statSync(out).size === statSync(src).size) continue;
  mkdirSync(dirname(out), { recursive: true });
  copyFileSync(src, out);
  copied += 1;
}
console.log(`[vendor-assets] ${copied} file(s) updated, ${ASSETS.length - copied} already current.`);

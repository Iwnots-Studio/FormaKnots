import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { PDFDocument, rgb } from "pdf-lib";

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buf) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([len, name, data, crcBuf]);
}

function buildSubjectPngBuffer(w = 128, h = 128): Buffer {
  const rows: Buffer[] = [];
  const cx = w / 2;
  const cy = h / 2;
  const outerPadX = Math.floor(w * 0.16);
  const outerPadY = Math.floor(h * 0.14);
  const coreRadius = Math.min(w, h) * 0.22;

  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w * 3);
    row[0] = 0;
    for (let x = 0; x < w; x++) {
      const offset = 1 + x * 3;
      const inCard =
        x >= outerPadX && x <= w - outerPadX && y >= outerPadY && y <= h - outerPadY;

      if (!inCard) {
        row[offset] = 246;
        row[offset + 1] = 248;
        row[offset + 2] = 252;
        continue;
      }

      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      const isBorder =
        x < outerPadX + 4 ||
        x > w - outerPadX - 4 ||
        y < outerPadY + 4 ||
        y > h - outerPadY - 4;
      const isAccentStripe = y >= Math.floor(h * 0.68) && y <= Math.floor(h * 0.74);

      if (isBorder) {
        row[offset] = 22;
        row[offset + 1] = 44;
        row[offset + 2] = 112;
      } else if (dist <= coreRadius * 0.55) {
        row[offset] = 251;
        row[offset + 1] = 191;
        row[offset + 2] = 36;
      } else if (dist <= coreRadius) {
        row[offset] = 234;
        row[offset + 1] = 88;
        row[offset + 2] = 12;
      } else if (isAccentStripe) {
        row[offset] = 16;
        row[offset + 1] = 185;
        row[offset + 2] = 129;
      } else {
        const tx = (x - outerPadX) / Math.max(1, w - 2 * outerPadX);
        const ty = (y - outerPadY) / Math.max(1, h - 2 * outerPadY);
        row[offset] = Math.round(28 + tx * 46);
        row[offset + 1] = Math.round(78 + ty * 44);
        row[offset + 2] = Math.round(218 - tx * 30);
      }
    }
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const idat = zlib.deflateSync(Buffer.concat(rows));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function buildWavBuffer(durationSec = 0.4, sampleRate = 22050): Buffer {
  const numSamples = Math.floor(durationSec * sampleRate);
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < numSamples; i++) {
    const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 14000);
    buf.writeInt16LE(sample, 44 + i * 2);
  }
  return buf;
}

const SCREENSHOT_DIR = path.resolve(__dirname, "../../docs/screenshots");

async function buildSamplePdfBuffer(label: string, width = 595, height = 842): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const p = doc.addPage([width, height]);
  p.drawRectangle({
    x: 24,
    y: 24,
    width: width - 48,
    height: height - 48,
    borderWidth: 3,
    borderColor: rgb(0.15, 0.39, 0.92),
  });
  p.drawText(label, { x: 60, y: height - 90, size: 22, color: rgb(0.06, 0.09, 0.16) });
  return Buffer.from(await doc.save());
}

test.describe("FormaKnot by IWNOTS E2E & Visual Validation", () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test.beforeEach(async ({ page }) => {
    const customWorker = process.env.PLAYWRIGHT_WORKER_URL;
    if (customWorker) {
      await page.addInitScript((url) => {
        window.localStorage.setItem("formaknot_custom_worker_url", url);
      }, customWorker);
    }
  });

  test("Homepage Smart Dropzone, toggles, and multi-breakpoint visual captures", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(/FormaKnot/i).first()).toBeVisible();
    await expect(page.getByText(/by IWNOTS/i).first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "home-light-1440.png"), fullPage: false });

    // Switch to Dark Mode + EN language toggle
    await page.getByRole("button", { name: /Switch to dark mode/i }).click();
    await page.getByRole("button", { name: /Switch language/i }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "home-dark-1440.png"), fullPage: false });

    // Capture tablet & mobile breakpoints and assert zero horizontal overflow
    for (const vp of [
      { width: 1024, height: 800, name: "home-dark-1024.png" },
      { width: 768, height: 900, name: "home-dark-768.png" },
      { width: 375, height: 812, name: "home-dark-375.png" },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflow).toBe(false);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, vp.name), fullPage: false });
    }

    // Reset to desktop light mode and test Smart Auto-Detect Dropzone
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("button", { name: /Switch to light mode/i }).click();
    const pdfBuf = await buildSamplePdfBuffer("Smart Dropzone PDF");
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "contract.pdf",
      mimeType: "application/pdf",
      buffer: pdfBuf,
    });
    await expect(page.getByText(/contract\.pdf|1 file/i)).toBeVisible();
    await expect(page.getByText(/Target-Size PDF/i).first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "home-smart-detect.png"), fullPage: false });
  });

  test("Custom Mode + Saved Preset + End-to-End PDF Target Compression & Before/After Inspector", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/tools/compress-pdf");

    const pdfBuf = await buildSamplePdfBuffer("FormaKnot Compression Test");
    await page.locator('input[type="file"]').setInputFiles({
      name: "sample.pdf",
      mimeType: "application/pdf",
      buffer: pdfBuf,
    });

    await page.getByRole("button", { name: /^(Advanced|Lanjutan)$/i }).click();
    await page.getByPlaceholder(/Preset name|Nama preset/i).fill("Portal < 250KB");
    await page.getByRole("button", { name: /Save Preset|Simpan Preset/i }).click();
    await expect(page.getByRole("button", { name: "Portal < 250KB", exact: true })).toBeVisible();

    await page.getByRole("button", { name: /Run Processing|Mulai Proses/i }).click();
    await expect(page.getByText(/Result Preview|Pratinjau Hasil/i)).toBeVisible({
      timeout: 20_000,
    });
    const pdfStage = page.locator('[data-preview-stage="true"]').first();
    await expect(pdfStage).toBeVisible({ timeout: 15_000 });
    // Compress PDF hides unnecessary Before->After comparison slider and gives tall A4 ratio
    await expect(page.getByLabel("Before and after visual split comparison slider")).toHaveCount(0);
    const pdfBox = (await pdfStage.boundingBox())!;
    expect(pdfBox.height).toBeGreaterThanOrEqual(520);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "workspace-compress-inspector.png"),
      fullPage: true,
    });
  });

  test("Client-Side Browser-Only PDF Merge & Interactive PDF Studio + Pipeline Builder", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/tools/merge-pdf");

    const pdfA = await buildSamplePdfBuffer("Page A");
    const pdfB = await buildSamplePdfBuffer("Page B");
    await page.locator('input[type="file"]').setInputFiles([
      { name: "a.pdf", mimeType: "application/pdf", buffer: pdfA },
      { name: "b.pdf", mimeType: "application/pdf", buffer: pdfB },
    ]);
    await page.getByRole("button", { name: /Run Processing|Mulai Proses/i }).click();
    await expect(page.getByText("formaknot_merged.pdf")).toBeVisible({ timeout: 15_000 });

    // Multi-page merged PDF shows ALL slides and omits irrelevant Before->After split slider
    await expect(page.getByLabel("Before and after visual split comparison slider")).toHaveCount(0);
    const slideItems = page.locator("[data-pdf-slide-item]");
    await expect(slideItems).toHaveCount(2, { timeout: 15_000 });
    await page.getByRole("button", { name: /Semua Slide \(2\)|All Slides \(2\)/i }).click();
    await expect(slideItems).toHaveCount(2);
    await page.getByTestId("pdf-slides-preview").scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "merge-pdf-all-slides.png"),
      fullPage: true,
    });

    // Interactive PDF Studio
    await page.goto("/studio");
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "studio.pdf",
      mimeType: "application/pdf",
      buffer: pdfA,
    });
    await expect(page.getByText(/Pages \(1\)/i)).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "studio-workspace.png"), fullPage: true });

    // Pipeline Builder execution with rich PNG + full catalog + output capture
    await page.goto("/pipeline");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "pipeline-builder-catalog.png"), fullPage: false });
    await page.locator('input[type="file"]').setInputFiles({
      name: "artwork.png",
      mimeType: "image/png",
      buffer: buildSubjectPngBuffer(120, 120),
    });
    await page.getByRole("button", { name: /Execute Full Pipeline/i }).click();
    await expect(page.getByText(/steps completed sequentially/i)).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "pipeline-executed.png"), fullPage: true });
  });

  test("PDF Studio landscape rotation renders unclipped upright preview", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/studio");

    // 2-page landscape PDF (842 x 595) simulating rotated scan like user report
    const doc = await PDFDocument.create();
    const p1 = doc.addPage([842, 595]);
    p1.drawRectangle({
      x: 24,
      y: 24,
      width: 794,
      height: 547,
      borderWidth: 3,
      borderColor: rgb(0.15, 0.39, 0.92),
    });
    p1.drawText("Page 1 Header: Invoice #2026-01 (Top Edge)", { x: 60, y: 520, size: 22, color: rgb(0.06, 0.09, 0.16) });
    p1.drawText("Page 1 Footer: Signed & Verified (Bottom Edge)", { x: 60, y: 60, size: 18, color: rgb(0.92, 0.34, 0.05) });
    const p2 = doc.addPage([842, 595]);
    p2.drawText("Page 2 Sideways Landscape", { x: 60, y: 500, size: 22, color: rgb(0.06, 0.09, 0.16) });
    const landscapeBuf = Buffer.from(await doc.save());

    await page.locator('input[type="file"]').first().setInputFiles({
      name: "landscape_scan.pdf",
      mimeType: "application/pdf",
      buffer: landscapeBuf,
    });
    await expect(page.getByText(/Pages \(2\)/i)).toBeVisible({ timeout: 15_000 });

    const activePreviewImg = page.locator('img[alt*="Active"]').or(page.locator('img[alt*="#1"]')).last();
    await expect(activePreviewImg).toBeVisible();
    const boxBefore = await activePreviewImg.boundingBox();
    expect(boxBefore).not.toBeNull();
    expect(boxBefore!.width).toBeGreaterThan(boxBefore!.height);

    // Click Rotate 90deg toolbar button on page #1
    await page.getByRole("button", { name: /Rotate 90/i }).first().click();

    await expect
      .poll(async () => {
        const b = await activePreviewImg.boundingBox();
        return b ? b.height > b.width : false;
      })
      .toBe(true);

    const thumbImg = page.locator('img[alt*="Page 1"]').first();
    const thumbBox = await thumbImg.boundingBox();
    expect(thumbBox).not.toBeNull();
    expect(thumbBox!.height).toBeGreaterThan(thumbBox!.width);

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "studio-rotated-portrait.png"), fullPage: false });
  });

  test("Command Palette (Ctrl+K), Shareable Config URL, Favicon & Compare PDF", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // Trigger Ctrl+K Command Palette after React hydration settles
    await page.locator("h1").click();
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: /Global Command Palette/i });
    await expect(dialog).toBeVisible();
    const searchInput = dialog.getByPlaceholder(/Jump to any tool|Ketik nama tool/i);
    await searchInput.fill("archive");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "command-palette.png"), fullPage: false });
    await searchInput.press("Enter");
    await expect(page).toHaveURL(/\/tools\/archive-optimizer/);

    // Shareable ?config= hydration
    const cfgPayload = Buffer.from(
      JSON.stringify({ presetTab: "custom", compressionMode: "target_size", targetSizeKb: 321 })
    ).toString("base64url");
    await page.goto(`/tools/compress-pdf?config=${cfgPayload}`);
    await expect(page.getByLabel(/Target Cap \(KB\)/i)).toHaveValue("321");

    // Favicon & PWA Pack tool E2E
    await page.goto("/tools/favicon-generator");
    await page.locator('input[type="file"]').setInputFiles({
      name: "brand.png",
      mimeType: "image/png",
      buffer: buildSubjectPngBuffer(128, 128),
    });
    await page.getByRole("button", { name: /Run Processing|Mulai Proses/i }).click();
    await expect(page.getByText("formaknot_favicon_pack.zip")).toBeVisible({ timeout: 20_000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "tool-favicon-pack.png"), fullPage: true });

    // Compare PDF tool E2E
    await page.goto("/tools/compare-pdf");
    const pdfA = await buildSamplePdfBuffer("Contract Draft V1");
    const pdfB = await buildSamplePdfBuffer("Contract Signed V2");
    await page.locator('input[type="file"]').first().setInputFiles([
      { name: "v1.pdf", mimeType: "application/pdf", buffer: pdfA },
      { name: "v2.pdf", mimeType: "application/pdf", buffer: pdfB },
    ]);
    await page.getByRole("button", { name: /Run Processing|Mulai Proses/i }).click();
    await expect(page.getByText(/PDF Comparison Report|Laporan Perbandingan PDF/i)).toBeVisible({
      timeout: 20_000,
    });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "compare-pdf-diff.png"), fullPage: true });

    // Universal Upscaler E2E (2x PNG -> OpenCV Super-Res) + Upscale PDF
    await page.goto("/tools/universal-upscaler");
    await page.locator('input[type="file"]').setInputFiles({
      name: "sprite.png",
      mimeType: "image/png",
      buffer: buildSubjectPngBuffer(96, 96),
    });
    await page.getByRole("button", { name: /Run Processing|Mulai Proses/i }).click();
    await expect(page.getByText(/opencv-upscaler/i)).toBeVisible({ timeout: 20_000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "universal-upscaler.png"), fullPage: true });

    await page.goto("/tools/upscale-pdf");
    await page.locator('input[type="file"]').setInputFiles({
      name: "blurry_scan.pdf",
      mimeType: "application/pdf",
      buffer: pdfA,
    });
    await page.getByRole("button", { name: /Run Processing|Mulai Proses/i }).click();
    await expect(page.getByText(/pymupdf-opencv-upscaler/i)).toBeVisible({ timeout: 20_000 });
  });

  test("Interactive PDF Studio allows move, resize, rotate, duplicate, and inline/live edit", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/studio");

    const pdfDoc = await buildSamplePdfBuffer("Editable Studio Target");
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "editable.pdf",
      mimeType: "application/pdf",
      buffer: pdfDoc,
    });
    await expect(page.getByText(/Pages \(1\)/i)).toBeVisible({ timeout: 15_000 });

    // Place text onto canvas -> immediately auto-selects it
    const activeImg = page.locator('img[alt="Active page 1"]');
    const imgBox = (await activeImg.boundingBox())!;
    await page.mouse.click(imgBox.x + imgBox.width * 0.25, imgBox.y + imgBox.height * 0.25);

    const editTextInput = page.getByLabel("Edit selected text");
    await expect(editTextInput).toBeVisible();
    await editTextInput.fill("Modified Headline");
    await expect(page.locator("[data-studio-overlay-id]").first()).toContainText("Modified Headline");

    // Drag overlay to move it
    const overlay = page.locator("[data-studio-overlay-id]").first();
    const beforeMove = (await overlay.boundingBox())!;
    await page.mouse.move(beforeMove.x + beforeMove.width / 2, beforeMove.y + beforeMove.height / 2);
    await page.mouse.down();
    await page.mouse.move(beforeMove.x + beforeMove.width / 2 + 80, beforeMove.y + beforeMove.height / 2 + 70, {
      steps: 6,
    });
    await page.mouse.up();
    const afterMove = (await overlay.boundingBox())!;
    expect(afterMove.x).toBeGreaterThan(beforeMove.x + 40);
    expect(afterMove.y).toBeGreaterThan(beforeMove.y + 30);

    // Drag resize corner handle to enlarge text box & size
    const resizeHandle = page.getByRole("slider", { name: /Drag to resize element/i });
    const hBox = (await resizeHandle.boundingBox())!;
    await page.mouse.move(hBox.x + hBox.width / 2, hBox.y + hBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(hBox.x + 60, hBox.y + 36, { steps: 5 });
    await page.mouse.up();
    const afterResize = (await overlay.boundingBox())!;
    expect(afterResize.width).toBeGreaterThan(afterMove.width + 20);

    // Rotate +15° twice and verify export still works cleanly
    await page.getByRole("button", { name: "+15°" }).click();
    await page.getByRole("button", { name: "+15°" }).click();
    await expect(page.getByText(/Rotate \(30°\)/i)).toBeVisible();

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "studio-interactive-edit.png"), fullPage: true });

    // Duplicate and Delete one copy cleanly
    await page.getByRole("button", { name: /Duplicate/i }).click();
    await expect(page.locator("[data-studio-overlay-id]")).toHaveCount(2);
    await page.getByRole("button", { name: /Delete selected item/i }).click();
    await expect(page.locator("[data-studio-overlay-id]")).toHaveCount(1);

    // Export rotated & modified PDF locally
    await page.getByRole("button", { name: /Export PDF/i }).click();
    await expect(page.getByText(/Studio PDF ready/i)).toBeVisible({ timeout: 15_000 });

    // Interactive Watermark Canvas placement
    await page.goto("/tools/watermark-pdf");
    await page.locator('input[type="file"]').setInputFiles({
      name: "doc.pdf",
      mimeType: "application/pdf",
      buffer: pdfDoc,
    });
    const wmCanvas = page.getByText(/Interactive Watermark Canvas/i).locator("..").locator("..").locator("div.relative");
    const wmBox = (await wmCanvas.boundingBox())!;
    await page.mouse.click(wmBox.x + wmBox.width * 0.3, wmBox.y + wmBox.height * 0.7);
    await expect(page.getByRole("combobox", { name: /^Position$/i })).toHaveValue("custom");
    await page.getByRole("button", { name: /Run Processing|Mulai Proses/i }).click();
    await expect(page.getByText(/_watermarked\.pdf/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-preview-stage="true"]').first()).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "tool-watermark-canvas.png"), fullPage: true });
  });

  test("Batch per-file progress bars + AI Background Remover with transparent & solid modes", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/tools/remove-background");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/Background Remover|Hapus Background/i);

    const subjectPng = buildSubjectPngBuffer(120, 120);
    await page.locator('input[type="file"]').setInputFiles([
      { name: "portrait_01.png", mimeType: "image/png", buffer: subjectPng },
      { name: "product_02.png", mimeType: "image/png", buffer: subjectPng },
      { name: "anime_03.png", mimeType: "image/png", buffer: subjectPng },
    ]);

    await expect(page.getByText(/3\s+(Queued File|File di Antrean)/i)).toBeVisible();
    await expect(page.getByRole("combobox", { name: /Segmentation Model/i })).toBeVisible();

    await page.getByRole("button", { name: /Run Processing|Mulai Proses/i }).click();

    // Every batch file in queue renders an adjacent progressbar reaching 100%
    const rowBars = page.locator("ul li [role='progressbar']");
    await expect(rowBars).toHaveCount(3, { timeout: 20_000 });
    for (let idx = 0; idx < 3; idx++) {
      await expect(rowBars.nth(idx)).toHaveAttribute("aria-valuenow", "100", { timeout: 20_000 });
    }

    await expect(page.getByText(/portrait_01_nobg\.png/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/product_02_nobg\.png/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/anime_03_nobg\.png/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: /Download All|Unduh Semua/i })).toBeVisible();
    await page.waitForTimeout(200);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "batch-progress-bg-remover.png"),
      fullPage: true,
    });
  });

  test("Result previews match natural portrait/small aspect ratios and support zoom + drag-pan", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/tools/universal-upscaler");

    const portraitPng = buildSubjectPngBuffer(120, 240);
    await page.locator('input[type="file"]').setInputFiles({
      name: "tall_portrait.png",
      mimeType: "image/png",
      buffer: portraitPng,
    });
    await page.getByRole("button", { name: /Run Processing|Mulai Proses/i }).click();

    const stage = page.locator('[data-preview-stage="true"]').first();
    await expect(stage).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/120×240 → 240×480 px/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/^Portrait$/i)).toBeVisible();

    // Portrait preview box hugs portrait ratio tightly without empty horizontal voids
    const stageBox = (await stage.boundingBox())!;
    expect(stageBox.width).toBeLessThan(stageBox.height);
    expect(stageBox.width).toBeLessThan(260);

    // Zoom in to 200% and pan by dragging
    await page.getByRole("button", { name: "Zoom in preview" }).click();
    await page.getByRole("button", { name: "Zoom in preview" }).click();
    await expect(page.getByLabel("Preview zoom level")).toHaveText("200%");

    await stage.scrollIntoViewIfNeeded();
    const panBox = (await stage.boundingBox())!;
    await page.mouse.move(panBox.x + panBox.width / 2, panBox.y + panBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(panBox.x + panBox.width / 2 + 40, panBox.y + panBox.height / 2 + 50, {
      steps: 5,
    });
    await page.mouse.up();

    const zoomedInner = stage.locator("> div").first();
    const transformAttr = await zoomedInner.getAttribute("style");
    expect(transformAttr).toContain("scale(2)");
    expect(transformAttr).not.toContain("translate(0px, 0px)");

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "portrait-zoom-pan-inspector.png"),
      fullPage: true,
    });

    await page.getByRole("button", { name: "Reset zoom and pan" }).click();
    await expect(page.getByLabel("Preview zoom level")).toHaveText("100%");

    // Verify Studio canvas zoom in/out works accurately
    await page.goto("/studio");
    const pdfDoc = await buildSamplePdfBuffer("Studio Zoom Check");
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "zoom_test.pdf",
      mimeType: "application/pdf",
      buffer: pdfDoc,
    });
    await expect(page.getByText(/Pages \(1\)/i)).toBeVisible({ timeout: 15_000 });
    const studioImg = page.locator('img[alt="Active page 1"]');
    const beforeZoomW = (await studioImg.boundingBox())!.width;
    await page.getByRole("button", { name: "Zoom in Studio canvas" }).click();
    const afterZoomW = (await studioImg.boundingBox())!.width;
    expect(afterZoomW).toBeGreaterThan(beforeZoomW + 30);
  });

  test("Dashboard displays Popular + 8 category sections and Pipeline Builder exposes 24 grouped steps + recipes", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");

    const sections = page.locator("[data-category-section]");
    await expect(sections).toHaveCount(10);
    await expect(sections.first()).toHaveAttribute("data-category-section", "popular");
    await sections.first().scrollIntoViewIfNeeded();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "dashboard-grouped-sections.png"),
      fullPage: false,
    });

    await page.getByRole("button", { name: /Paling Populer \(8\)|Most Popular \(8\)/i }).click();
    await expect(page.locator("[data-category-section]")).toHaveCount(0);
    await expect(page.getByText(/Compress PDF|Kompres PDF/i).first()).toBeVisible();

    await page.getByRole("button", { name: /Video, GIF & Audio \(4\)/i }).click();
    await expect(page.locator("[data-category-section]")).toHaveCount(0);
    await expect(page.locator("h3", { hasText: /Video to Animated GIF|Video ke GIF Animasi/i })).toBeVisible();

    await page.goto("/pipeline");
    await expect(page.getByText(/24 (Operasi Tersedia|Modular Operations)/i)).toBeVisible();
    await page.getByRole("button", { name: /PDF -> Numbers \+ 2-Up|PDF -> Nomor \+ 2-Up/i }).click();
    await expect(page.getByText("Pipeline Steps (3)")).toBeVisible();

    await page.getByRole("button", { name: /Media & Arsip \(4\)|Media & Archive \(4\)/i }).click();
    await page.getByRole("button", { name: "Bundle Outputs into ZIP" }).click();
    await expect(page.getByText("Pipeline Steps (4)")).toBeVisible();

    const samplePdf = await buildSamplePdfBuffer("Expanded Pipeline Execution");
    await page.locator('input[type="file"]').setInputFiles({
      name: "report.pdf",
      mimeType: "application/pdf",
      buffer: samplePdf,
    });
    await page.getByRole("button", { name: /Execute Full Pipeline/i }).click();
    await expect(page.getByText(/All 4 steps completed sequentially/i)).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText(/formaknot_bundle\.zip/i)).toBeVisible();
  });

  test("Remove BG interactive Magic Restore & Magic Remove touch-up refines result image", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/tools/remove-background");

    const subjectPng = buildSubjectPngBuffer(180, 220);
    await page.locator('input[type="file"]').setInputFiles({
      name: "character_sample.png",
      mimeType: "image/png",
      buffer: subjectPng,
    });

    await page.getByRole("button", { name: /Run Processing|Mulai Proses/i }).click();
    await expect(page.getByText(/character_sample_nobg\.png/i)).toBeVisible({ timeout: 20_000 });

    const editBtn = page.getByRole("button", { name: /Magic Restore \/ (Hapus|Erase)/i });
    await expect(editBtn).toBeVisible();
    await editBtn.click();

    const editor = page.getByTestId("bg-mask-editor");
    await expect(editor).toBeVisible({ timeout: 10_000 });
    const stage = page.getByTestId("bg-editor-stage");
    await expect(stage).toBeVisible();
    await stage.scrollIntoViewIfNeeded();

    // Perform Magic Restore on transparent border region (x=4%, y=4%) where alpha was erased
    const box = (await stage.boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.04, box.y + box.height * 0.04);
    await expect(editor.getByRole("button", { name: "Undo" })).toBeEnabled();

    // Switch to Magic Remove and drag-erase inside the opaque subject region (center)
    await editor.getByRole("button", { name: "Magic Remove" }).click();
    await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.45);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.58, box.y + box.height * 0.55, { steps: 4 });
    await page.mouse.up();

    // Zoom to 150% and capture visual evidence of the Magic Touch-Up studio
    await editor.getByRole("button", { name: "Zoom in mask editor" }).click();
    await expect(editor.getByText("150%")).toBeVisible();
    await editor.scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "bg-magic-restore-erase.png"),
      fullPage: true,
    });

    // Apply edited mask back into the Before/After inspector
    await editor.getByRole("button", { name: /Terapkan ke Hasil|Apply Touch-Up/i }).click();
    await expect(editor).toHaveCount(0);
    await expect(page.getByText(/^(Area Diedit|Refined)$/)).toBeVisible();
    await expect(page.locator('[data-preview-stage="true"]').first()).toBeVisible();
  });

  test("Reposition PDF allows visual drag-to-shift, scaling, binding mirror & multi-slide output", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/tools/reposition-pdf");

    const doc = await PDFDocument.create();
    const p1 = doc.addPage([450, 600]);
    p1.drawText("Slide 1 Offset Check", { x: 40, y: 520, size: 20, color: rgb(0.1, 0.25, 0.7) });
    const p2 = doc.addPage([450, 600]);
    p2.drawText("Slide 2 Mirror Check", { x: 40, y: 520, size: 20, color: rgb(0.1, 0.25, 0.7) });
    const pdfBuf = Buffer.from(await doc.save());

    await page.locator('input[type="file"]').setInputFiles({
      name: "shift_me.pdf",
      mimeType: "application/pdf",
      buffer: pdfBuf,
    });

    const sheet = page.getByTestId("reposition-sheet-canvas");
    await expect(sheet).toBeVisible({ timeout: 10_000 });
    await sheet.scrollIntoViewIfNeeded();

    const sBox = (await sheet.boundingBox())!;
    await page.mouse.move(sBox.x + sBox.width * 0.5, sBox.y + sBox.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(sBox.x + sBox.width * 0.65, sBox.y + sBox.height * 0.58, { steps: 4 });
    await page.mouse.up();

    // Also test Binding Margin preset + A4 target sheet
    await page.getByRole("button", { name: /Preset Margin Jilid|Binding Margin/i }).click();
    await page.getByLabel("Target paper size").selectOption("A4");
    await expect(page.getByText(/X: \+36pt/i)).toBeVisible();

    await page.getByRole("button", { name: /Run Processing|Mulai Proses/i }).click();
    await expect(page.getByText(/shift_me_repositioned\.pdf/i)).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("[data-pdf-slide-item]")).toHaveCount(2, { timeout: 15_000 });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "pdf-reposition-workspace.png"),
      fullPage: true,
    });
  });

  test("Standalone pages live visual captures (/history with records, /privacy, /compare/formaknot-vs-smallpdf)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // Seed real local IndexedDB history by running an instant browser PDF merge first
    await page.goto("/tools/merge-pdf");
    const pdfA = await buildSamplePdfBuffer("History Entry Alpha");
    const pdfB = await buildSamplePdfBuffer("History Entry Beta");
    await page.locator('input[type="file"]').setInputFiles([
      { name: "alpha.pdf", mimeType: "application/pdf", buffer: pdfA },
      { name: "beta.pdf", mimeType: "application/pdf", buffer: pdfB },
    ]);
    await page.getByRole("button", { name: /Run Processing|Mulai Proses/i }).click();
    await expect(page.getByText("formaknot_merged.pdf")).toBeVisible({ timeout: 15_000 });

    await page.goto("/history");
    await expect(page.getByText("formaknot_merged.pdf")).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "history-page.png"), fullPage: true });

    await page.goto("/privacy");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "privacy-page.png"), fullPage: true });

    await page.goto("/compare/formaknot-vs-smallpdf");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "compare-smallpdf-page.png"),
      fullPage: true,
    });
  });

  test("Representative tools across all categories live visual captures", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const samplePdf = await buildSamplePdfBuffer("FormaKnot Sample Document 2026");

    // 1. PDF Layout (Crop & 2-Up)
    await page.goto("/tools/pdf-layout");
    await page.locator('input[type="file"]').setInputFiles({
      name: "layout_src.pdf",
      mimeType: "application/pdf",
      buffer: samplePdf,
    });
    await page.getByRole("button", { name: /Run Processing|Mulai Proses/i }).click();
    await expect(page.getByText("layout_src_layout.pdf")).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-preview-stage="true"]').first()).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "tool-pdf-layout.png"), fullPage: true });

    // 2. Data (CSV) -> Structured PDF
    await page.goto("/tools/data-to-pdf");
    await page.getByLabel(/Target Format/i).selectOption("pdf");
    await page.locator('input[type="file"]').setInputFiles({
      name: "sales_q4.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("Item,Qty,Total\nFormaKnot Pro,10,Free\nStudio Pack,25,Local\n", "utf-8"),
    });
    await page.getByRole("button", { name: /Run Processing|Mulai Proses/i }).click();
    await expect(page.getByText(/sales_q4\.pdf/i)).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "tool-data-to-pdf.png"), fullPage: true });

    // 3. eBook Converter (MD -> EPUB)
    await page.goto("/tools/ebook-converter");
    await page.locator('input[type="file"]').setInputFiles({
      name: "guide.md",
      mimeType: "text/markdown",
      buffer: Buffer.from("# FormaKnot Handbook\n\nComplete workflow guide by IWNOTS.\n", "utf-8"),
    });
    await page.getByRole("button", { name: /Run Processing|Mulai Proses/i }).click();
    await expect(page.getByText(/guide\.epub/i)).toBeVisible({ timeout: 15_000 });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "tool-ebook-converter.png"),
      fullPage: true,
    });

    // 4. Audio Converter (WAV -> MP3)
    await page.goto("/tools/audio-converter");
    await page.locator('input[type="file"]').setInputFiles({
      name: "tone.wav",
      mimeType: "audio/wav",
      buffer: buildWavBuffer(0.4),
    });
    await page.getByRole("button", { name: /Run Processing|Mulai Proses/i }).click();
    await expect(page.getByText(/tone\.mp3/i)).toBeVisible({ timeout: 20_000 });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "tool-audio-converter.png"),
      fullPage: true,
    });

    // 5. OCR Extract (PDF -> Text / Markdown)
    await page.goto("/tools/ocr-extract");
    await page.locator('input[type="file"]').setInputFiles({
      name: "scan_doc.pdf",
      mimeType: "application/pdf",
      buffer: samplePdf,
    });
    await page.getByRole("button", { name: /Run Processing|Mulai Proses/i }).click();
    await expect(page.getByText(/Result Preview|Pratinjau Hasil/i)).toBeVisible({ timeout: 25_000 });
    await expect(page.getByText(/scan_doc_ocr\.(txt|md)/i)).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "tool-ocr-extract.png"),
      fullPage: true,
    });

    // 6. Protect PDF (AES-256)
    await page.goto("/tools/protect-pdf");
    await page.locator('input[type="file"]').setInputFiles({
      name: "secret.pdf",
      mimeType: "application/pdf",
      buffer: samplePdf,
    });
    await page.getByPlaceholder("Enter strong password").fill("FormaKnot2026!");
    await page.getByRole("button", { name: /Run Processing|Mulai Proses/i }).click();
    await expect(page.getByText("secret_protected.pdf")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Merender seluruh halaman|Rendering all PDF/i)).toHaveCount(0, {
      timeout: 10_000,
    });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "tool-protect-pdf.png"),
      fullPage: true,
    });
  });

  test("Locked PDF displays single layperson-friendly error without duplicate banner or 99%", async ({ page }) => {
    const workerBase = process.env.PLAYWRIGHT_WORKER_URL || "http://127.0.0.1:8000";
    const rawPdf = await buildSamplePdfBuffer("Protected test PDF");
    const protRes = await page.request.post(`${workerBase}/api/v1/pdf/protect`, {
      multipart: {
        file: { name: "raw.pdf", mimeType: "application/pdf", buffer: rawPdf },
        options_json: JSON.stringify({ user_password: "Lock123!" }),
      },
    });
    expect(protRes.ok()).toBe(true);
    const lockedPdf = await protRes.body();

    await page.goto("/tools/compress-pdf");
    await page.locator('input[type="file"]').setInputFiles({
      name: "compiled_watermarked_protected.pdf",
      mimeType: "application/pdf",
      buffer: lockedPdf,
    });
    await page.getByRole("button", { name: "Strong" }).click();
    await page.getByRole("button", { name: /Run Processing|Mulai Proses/i }).click();

    const alerts = page.locator('main [role="alert"]');
    await expect(alerts).toHaveCount(1, { timeout: 15_000 });
    await expect(alerts.first()).toContainText(/terkunci kata sandi|Unlock PDF|Buka Kunci PDF/i);
    await expect(alerts.first()).not.toContainText(/Network request|ValueError|500/);
    await expect(page.getByText("99%")).toHaveCount(0);
  });

  test("Print Studio imposes a booklet with a live sheet proof and exports a print PDF", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/print?mode=booklet");
    await expect(page.getByRole("button", { name: /Booklet/i }).first()).toHaveAttribute("aria-pressed", "true");

    await page.locator('input[type="file"]').setInputFiles({
      name: "zine.pdf",
      mimeType: "application/pdf",
      buffer: await buildSamplePdfBuffer("Zine page", 420, 595),
    });
    await expect(page.getByTestId("print-sheet-preview")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/1 \/ 2/)).toBeVisible();

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: /Export print PDF|Ekspor PDF cetak/i }).click();
    expect((await download).suggestedFilename()).toBe("zine_booklet.pdf");
  });
});

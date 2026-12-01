import { expect, test } from "@playwright/test";
import { PDFDocument, rgb } from "pdf-lib";

async function buildSamplePdfBuffer(label: string): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  page.drawRectangle({
    x: 32,
    y: 32,
    width: 531,
    height: 778,
    borderWidth: 2,
    borderColor: rgb(0.15, 0.39, 0.92),
  });
  page.drawText(label, { x: 60, y: 740, size: 20, color: rgb(0.06, 0.09, 0.16) });
  return Buffer.from(await doc.save());
}

test.describe("Mobile & Offline Worker On-Device Fallback", () => {
  test("processes Compress PDF, Page Numbers PDF, and Pipeline locally when simulated on Capacitor Android with no Worker", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      (window as unknown as { Capacitor?: { isNativePlatform: () => boolean } }).Capacitor = {
        isNativePlatform: () => true,
      };
    });
    await page.route("**/api/v1/**", (route) => route.abort("failed"));

    const pdfBuf = await buildSamplePdfBuffer("Android On-Device Test Document");

    // 1. Compress PDF (previously server-only, now hybrid on-device)
    await page.goto("/tools/compress-pdf");
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "android_compress.pdf",
      mimeType: "application/pdf",
      buffer: pdfBuf,
    });
    await page.getByRole("button", { name: /Mulai Proses|Run Processing/i }).click();
    await expect(page.getByText(/browser-pdf/i).first()).toBeVisible({ timeout: 25_000 });
    await expect(page.locator('main [role="alert"]')).toHaveCount(0);

    // 2. Page Numbers PDF (previously server-only, now hybrid on-device)
    await page.goto("/tools/page-numbers-pdf");
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "android_numbers.pdf",
      mimeType: "application/pdf",
      buffer: pdfBuf,
    });
    await page.getByRole("button", { name: /Mulai Proses|Run Processing/i }).click();
    await expect(page.getByText(/browser-pdf-lib/i).first()).toBeVisible({ timeout: 25_000 });
    await expect(page.locator('main [role="alert"]')).toHaveCount(0);

    // 3. Multi-Step Pipeline Builder on-device fallback (Default pipeline + PDF upload directly)
    await page.goto("/pipeline");
    await expect(page.getByText(/Mode On-Device aktif|On-Device Mode active/i).first()).toBeVisible();
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "android_default_pipe.pdf",
      mimeType: "application/pdf",
      buffer: pdfBuf,
    });
    await page.getByRole("button", { name: /Execute Full Pipeline/i }).click();
    await expect(page.getByRole("button", { name: /Download Output/i })).toBeVisible({
      timeout: 25_000,
    });
    await expect(page.locator('main [role="alert"]')).toHaveCount(0);

    // 3b. Booklet recipe pipeline on-device
    await page.getByRole("button", { name: /PDF -> Nomor \+ 2-Up \+ Kompres|PDF -> Numbers \+ 2-Up \+ Compress/i }).click();
    await page.getByRole("button", { name: /Execute Full Pipeline/i }).click();
    await expect(page.getByRole("button", { name: /Download Output/i })).toBeVisible({
      timeout: 25_000,
    });
    await expect(page.locator('main [role="alert"]')).toHaveCount(0);

    // 4. Server-exclusive tool shows clear layperson Privacy Worker guidance instead of failing
    await page.goto("/tools/word-to-pdf");
    await expect(page.getByRole("link", { name: /Hubungkan Worker|Connect Worker/i })).toBeVisible();
  });
});

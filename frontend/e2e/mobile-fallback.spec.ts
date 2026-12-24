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
      (window as unknown as {
        __fkExportStats?: { saveCalls: number; shareCalls: number; pickedFolder: boolean };
        Capacitor?: unknown;
        FormaKnotAndroid?: unknown;
      }).__fkExportStats = { saveCalls: 0, shareCalls: 0, pickedFolder: false };

      (window as unknown as { Capacitor?: unknown }).Capacitor = {
        isNativePlatform: () => true,
        Plugins: {
          Filesystem: {
            writeFile: async (opts: { path: string }) => ({
              uri: `file:///cache/${opts.path}`,
            }),
          },
          Share: {
            share: async () => {
              (
                window as unknown as { __fkExportStats: { shareCalls: number } }
              ).__fkExportStats.shareCalls += 1;
              return {};
            },
          },
        },
      };

      (window as unknown as { FormaKnotAndroid?: unknown }).FormaKnotAndroid = {
        getDefaultSaveFolderJson: () => window.localStorage.getItem("__mock_android_folder") || "",
        pickDefaultSaveFolder: () => {
          (
            window as unknown as { __fkExportStats: { pickedFolder: boolean } }
          ).__fkExportStats.pickedFolder = true;
          const next = JSON.stringify({
            uri: "content://tree/primary%3ADownload%2FFormaKnot",
            label: "Download/FormaKnot",
          });
          window.localStorage.setItem("__mock_android_folder", next);
          window.dispatchEvent(
            new CustomEvent("formaknot:android-folder-changed", {
              detail: JSON.parse(next),
            })
          );
        },
        clearDefaultSaveFolder: () => {
          window.localStorage.removeItem("__mock_android_folder");
          window.dispatchEvent(
            new CustomEvent("formaknot:android-folder-changed", { detail: {} })
          );
        },
        saveFileToUserLocation: (_uri: string, name: string) => {
          (
            window as unknown as { __fkExportStats: { saveCalls: number } }
          ).__fkExportStats.saveCalls += 1;
          window.dispatchEvent(
            new CustomEvent("formaknot:android-save-result", {
              detail: { status: "saved", name, folder: "Download/FormaKnot" },
            })
          );
        },
      };
    });
    await page.route("**/api/v1/**", (route) => route.abort("failed"));

    const pdfBuf = await buildSamplePdfBuffer("Android On-Device Test Document");

    // 1. Compress PDF + Verify 2 distinct export buttons (Save-to-Folder & Share)
    await page.goto("/tools/compress-pdf");
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "android_compress.pdf",
      mimeType: "application/pdf",
      buffer: pdfBuf,
    });
    await page.getByRole("button", { name: /Mulai Proses|Run Processing/i }).click();
    await expect(page.getByText(/browser-pdf/i).first()).toBeVisible({ timeout: 25_000 });
    await expect(page.locator('main [role="alert"]')).toHaveCount(0);

    // Choose folder & click Download vs Share separately
    await page.getByRole("button", { name: /Atur Folder|Set Folder/i }).first().click();
    await expect(page.getByText(/Folder: Download\/FormaKnot/i).first()).toBeVisible();
    await page.getByRole("button", { name: /^Unduh$|^Download$/i }).first().click();
    await expect(page.getByText(/Tersimpan.*Download\/FormaKnot/i).first()).toBeVisible();
    await page.getByRole("button", { name: /^Bagikan$|^Share$/i }).first().click();
    await expect
      .poll(async () =>
        page.evaluate(
          () =>
            (
              window as unknown as {
                __fkExportStats: { saveCalls: number; shareCalls: number; pickedFolder: boolean };
              }
            ).__fkExportStats
        )
      )
      .toEqual({ saveCalls: 1, shareCalls: 1, pickedFolder: true });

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
    await expect(page.getByRole("button", { name: /^Bagikan$|^Share$/i }).first()).toBeVisible();
    await page.getByRole("button", { name: /Download Output/i }).click();
    await expect(page.getByText(/Tersimpan.*Download\/FormaKnot/i).first()).toBeVisible();
    await expect(page.locator('main [role="alert"]')).toHaveCount(0);

    // 4. Server-exclusive tool & Privacy Android Save Folder panel
    await page.goto("/tools/word-to-pdf");
    await expect(page.getByRole("link", { name: /Hubungkan Worker|Connect Worker/i })).toBeVisible();

    await page.goto("/privacy");
    await expect(page.getByText(/Folder Simpan Unduhan Android|Android Download Save Folder/i)).toBeVisible();
    await expect(page.locator("main").getByText("Download/FormaKnot").first()).toBeVisible();
  });
});

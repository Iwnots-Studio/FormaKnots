import { describe, expect, it } from "vitest";
import { detectSmartSuggestions, formatBytes } from "@/lib/tools/autoDetect";
import {
  convertTabularInBrowser,
  csvToJsonRecords,
  ebookConvertInBrowser,
  jsonToCsvText,
  textDocumentToPdfInBrowser,
} from "@/lib/client-engines/dataClient";
import { TOOLS_REGISTRY, CATEGORY_ORDER, POPULAR_TOOL_SLUGS, getPopularTools } from "@/lib/tools/registry";
import { PIPELINE_RECIPES, PIPELINE_STEP_CATALOG } from "@/components/pipeline/pipelineCatalog";
import { getSeoGuideForTool } from "@/lib/tools/seoContent";
import { deleteCustomPreset, listCustomPresets, saveCustomPreset } from "@/lib/storage/customPresets";
import { buildShareableConfigUrl, decodeShareConfig, encodeShareConfig } from "@/lib/tools/shareConfig";
import { computeFittedBox } from "@/components/shared/ZoomablePreviewFrame";
import { supportsVisualCompareSlider } from "@/lib/tools/previewMedia";
import { PDFDocument } from "pdf-lib";
import { formatUserFriendlyError } from "@/lib/errors/humanizeError";
import { repositionPdfInBrowser } from "@/lib/client-engines/pdfClient";
import {
  addPageNumbersInBrowser,
  fillPdfFormsInBrowser,
  inspectPdfFormsInBrowser,
  layoutPdfInBrowser,
} from "@/lib/client-engines/pdfExtendedClient";
import { packZipInBrowser } from "@/lib/client-engines/archiveClient";
import { runPipelineInBrowser } from "@/lib/client-engines/pipelineClient";
import {
  appendWorkerTokenQuery,
  clearAndroidDefaultSaveFolder,
  getAndroidDefaultSaveFolder,
  getPlatformKind,
  getWorkerAuthHeaders,
  hasConfiguredWorkerEndpoint,
  inferExportMimeType,
  pickAndroidDefaultSaveFolder,
  probeWorkerAvailability,
  resolveRuntimeApiBaseUrl,
  saveExportedBlob,
  setCachedWorkerReachable,
  setCustomWorkerConfig,
  shareExportedBlob,
} from "@/lib/platform/runtime";
import {
  applyMagicRegionMask,
  compositeAlphaMaskRgba,
  paintBrushMaskStroke,
} from "@/lib/tools/bgMaskRefine";

describe("FormaKnot autoDetect & Registry", () => {
  it("detects multi-PDF uploads and recommends merge & target-size tools", () => {
    const { summary, suggestions } = detectSmartSuggestions([
      { name: "a.pdf", size: 204800, type: "application/pdf" },
      { name: "b.pdf", size: 102400, type: "application/pdf" },
    ]);
    expect(summary.hasPdf).toBe(true);
    expect(summary.count).toBe(2);
    expect(suggestions.some((s) => s.tool.slug === "merge-pdf")).toBe(true);
    expect(suggestions.some((s) => s.tool.slug === "target-size-pdf")).toBe(true);
  });

  it("detects video files and suggests FFmpeg video/GIF/audio tools", () => {
    const { summary, suggestions } = detectSmartSuggestions([
      { name: "demo.mp4", size: 5_242_880, type: "video/mp4" },
    ]);
    expect(summary.hasVideo).toBe(true);
    expect(suggestions.map((s) => s.tool.slug)).toContain("compress-video");
    expect(suggestions.map((s) => s.tool.slug)).toContain("video-to-gif");
  });

  it("formats byte counters cleanly", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(1048576)).toBe("1.0 MB");
  });

  it("provides non-empty SEO guides and FAQs for every registered tool", () => {
    expect(TOOLS_REGISTRY.length).toBeGreaterThanOrEqual(39);
    for (const tool of TOOLS_REGISTRY) {
      const guide = getSeoGuideForTool(tool);
      expect(guide.howToStepsEn.length).toBeGreaterThanOrEqual(3);
      expect(guide.faqs.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("recommends universal-upscaler, remove-background, and upscale-pdf", () => {
    const imgDet = detectSmartSuggestions([{ name: "photo.png", size: 2048 }]);
    expect(imgDet.suggestions.map((s) => s.tool.slug)).toContain("universal-upscaler");
    expect(imgDet.suggestions.map((s) => s.tool.slug)).toContain("remove-background");

    const pdfDet = detectSmartSuggestions([{ name: "scan.pdf", size: 4096 }]);
    expect(pdfDet.suggestions.map((s) => s.tool.slug)).toContain("upscale-pdf");
  });

  it("detects archive (.zip) and ebook (.epub) uploads accurately", () => {
    const zipDet = detectSmartSuggestions([{ name: "bundle.zip", size: 4096 }]);
    expect(zipDet.summary.hasArchive).toBe(true);
    expect(zipDet.suggestions.map((s) => s.tool.slug)).toContain("archive-optimizer");

    const epubDet = detectSmartSuggestions([{ name: "novel.epub", size: 8192 }]);
    expect(epubDet.summary.hasEbook).toBe(true);
    expect(epubDet.suggestions.map((s) => s.tool.slug)).toContain("ebook-converter");
  });

  it("encodes and decodes shareable URL configs safely", () => {
    const payload = { presetTab: "custom", compressionMode: "target_size", targetSizeKb: 350 };
    const encoded = encodeShareConfig(payload);
    expect(decodeShareConfig<typeof payload>(encoded)).toEqual(payload);
    const fullUrl = buildShareableConfigUrl("https://formaknot.iwnots.dev/tools/compress-pdf", payload);
    expect(fullUrl).toContain("?config=");
    const param = new URL(fullUrl).searchParams.get("config") || "";
    expect(decodeShareConfig<typeof payload>(param)).toEqual(payload);
    expect(decodeShareConfig("not-valid-b64!")).toBeNull();
  });
});

describe("Browser Tabular Data Converter", () => {
  it("round-trips CSV <-> JSON accurately", async () => {
    const csv = "name,role\nAlice,Engineer\nBob,Designer";
    const rows = csvToJsonRecords(csv);
    expect(rows).toEqual([
      { name: "Alice", role: "Engineer" },
      { name: "Bob", role: "Designer" },
    ]);
    const regeneratedCsv = jsonToCsvText(JSON.stringify(rows));
    expect(regeneratedCsv).toContain("Alice,Engineer");

    const file = new File([csv], "team.csv", { type: "text/csv" });
    const mdRes = await convertTabularInBrowser(file, "md");
    expect(await mdRes.blob.text()).toContain("| Alice | Engineer |");
  });
});

describe("Custom Preset Storage", () => {
  it("saves, lists, and deletes custom presets safely with mocked localStorage", () => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, "window", {
      value: {
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => store.set(k, v),
        },
      },
      configurable: true,
    });

    const created = saveCustomPreset("compress-pdf", "Portal < 500KB", { targetSizeKb: 500 });
    expect(listCustomPresets("compress-pdf")).toHaveLength(1);
    expect(listCustomPresets("compress-pdf")[0].name).toBe("Portal < 500KB");

    deleteCustomPreset(created.id);
    expect(listCustomPresets("compress-pdf")).toHaveLength(0);
  });
});

describe("Aspect-Fitted Preview Box Sizing", () => {
  it("keeps portrait images narrow without wasting full horizontal section width", () => {
    const portrait = computeFittedBox(800, 1200, 760, 420, 140);
    expect(portrait.height).toBe(420);
    expect(portrait.width).toBe(280);
    expect(portrait.width).toBeLessThan(portrait.height);
  });

  it("fits small images compactly without blowing up across the entire section", () => {
    const smallSq = computeFittedBox(64, 64, 760, 420, 140);
    expect(smallSq.width).toBe(140);
    expect(smallSq.height).toBe(140);
  });
});

describe("Grouped Dashboard Registry & Expanded Pipeline Catalog", () => {
  it("groups all 75 registry tools into 9 non-empty ordered categories plus 8 popular tools", () => {
    expect(CATEGORY_ORDER).toHaveLength(9);
    expect(TOOLS_REGISTRY).toHaveLength(75);
    for (const cat of CATEGORY_ORDER) {
      expect(TOOLS_REGISTRY.filter((t) => t.category === cat).length).toBeGreaterThanOrEqual(4);
    }

    const popular = getPopularTools();
    expect(POPULAR_TOOL_SLUGS).toHaveLength(8);
    expect(popular).toHaveLength(8);
    expect(new Set(popular.map((t) => t.slug)).size).toBe(8);

    const browserOnlyPopular = getPopularTools(
      TOOLS_REGISTRY.filter((t) => t.executionMode !== "server"),
    );
    expect(browserOnlyPopular.length).toBeGreaterThan(0);
    expect(browserOnlyPopular.every((t) => t.executionMode !== "server")).toBe(true);
  });

  it("exposes all 24 modular operations and 5 recipes in Pipeline Builder", () => {
    expect(PIPELINE_STEP_CATALOG).toHaveLength(24);
    expect(PIPELINE_RECIPES.length).toBeGreaterThanOrEqual(5);
  });

  it("repositions PDF pages locally with target A4 scaling and rotation", async () => {
    const src = await PDFDocument.create();
    const p1 = src.addPage([300, 300]);
    p1.drawText("HELLO REPOSITION", { x: 30, y: 200, size: 16 });
    src.addPage([300, 300]); // Blank page guard check
    const pdfBytes = await src.save();
    const file = new File([new Uint8Array(pdfBytes)], "square.pdf", { type: "application/pdf" });

    const outBlob = await repositionPdfInBrowser(file, {
      offsetXPt: 36,
      offsetYPt: -18,
      scalePercent: 90,
      rotateDeg: 90,
      targetPageSize: "A4",
      orientation: "portrait",
      align: "center",
      mirrorEvenPages: true,
      pageRange: "all",
    });

    const outDoc = await PDFDocument.load(await outBlob.arrayBuffer());
    expect(outDoc.getPageCount()).toBe(2);
    const sz = outDoc.getPage(0).getSize();
    expect(Math.round(sz.width)).toBe(595);
    expect(Math.round(sz.height)).toBe(842);
  });

  it("performs edge-aware Magic Restore, Magic Remove, brush painting, and backdrop compositing", () => {
    const w = 24;
    const h = 24;
    const orig = new Uint8ClampedArray(w * h * 4);
    const alpha = new Uint8ClampedArray(w * h);

    // Paint blue background (30, 60, 220) everywhere; white subject (250, 250, 250) on x=4..12;
    // separated by dark wall (15, 15, 15) on x=13
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const idx = (y * w + x) * 4;
        if (x === 13) {
          orig[idx] = 15;
          orig[idx + 1] = 15;
          orig[idx + 2] = 15;
          alpha[y * w + x] = 255;
        } else if (x >= 4 && x <= 12 && y >= 4 && y <= 18) {
          orig[idx] = 250;
          orig[idx + 1] = 250;
          orig[idx + 2] = 250;
          alpha[y * w + x] = 0; // Accidentally erased foreground region
        } else {
          orig[idx] = 30;
          orig[idx + 1] = 60;
          orig[idx + 2] = 220;
          alpha[y * w + x] = x >= 15 ? 255 : 0; // Leftover blue background blob at x >= 15
        }
        orig[idx + 3] = 255;
      }
    }

    // Magic Restore inside erased white region should restore (8, 10) without restoring blue bg (1, 1) or jumping wall
    const restoredCount = applyMagicRegionMask({
      origRgba: orig,
      alphaMask: alpha,
      width: w,
      height: h,
      seedX: 8,
      seedY: 10,
      mode: "magic-restore",
      radius: 10,
      tolerance: 25,
      softnessPx: 0,
    });
    expect(restoredCount).toBeGreaterThan(20);
    expect(alpha[10 * w + 8]).toBe(255);
    expect(alpha[10 * w + 6]).toBe(255);
    expect(alpha[1 * w + 1]).toBe(0);

    // Magic Remove inside stray blue island (18, 10) should erase it while keeping dark wall (13, 10)
    const removedCount = applyMagicRegionMask({
      origRgba: orig,
      alphaMask: alpha,
      width: w,
      height: h,
      seedX: 18,
      seedY: 10,
      mode: "magic-remove",
      radius: 8,
      tolerance: 25,
      softnessPx: 0,
    });
    expect(removedCount).toBeGreaterThan(15);
    expect(alpha[10 * w + 18]).toBe(0);
    expect(alpha[10 * w + 13]).toBe(255);

    // Brush stroke restore + solid compositing
    paintBrushMaskStroke({
      alphaMask: alpha,
      width: w,
      height: h,
      x0: 2,
      y0: 2,
      x1: 3,
      y1: 2,
      radius: 1,
      mode: "restore",
      softnessPx: 0,
    });
    expect(alpha[2 * w + 2]).toBe(255);

    const out = new Uint8ClampedArray(w * h * 4);
    compositeAlphaMaskRgba(orig, alpha, out, {
      bgMode: "solid",
      bgColorHex: "#FF0000",
    });
    // Erased pixel (18, 10) gets solid red backdrop; restored white pixel (8, 10) keeps white
    expect(out[(10 * w + 18) * 4]).toBe(255);
    expect(out[(10 * w + 18) * 4 + 1]).toBe(0);
    expect(out[(10 * w + 8) * 4]).toBe(250);
  });

  it("hides Before/After split slider on non-visual PDF & merge workflows", () => {
    expect(supportsVisualCompareSlider("merge-pdf")).toBe(false);
    expect(supportsVisualCompareSlider("compress-pdf")).toBe(false);
    expect(supportsVisualCompareSlider("target-size-pdf")).toBe(false);
    expect(supportsVisualCompareSlider("images-to-pdf")).toBe(false);
    expect(supportsVisualCompareSlider("split-pdf")).toBe(false);
    expect(supportsVisualCompareSlider("protect-pdf")).toBe(false);
    expect(supportsVisualCompareSlider("remove-background")).toBe(true);
    expect(supportsVisualCompareSlider("universal-upscaler")).toBe(true);
    expect(supportsVisualCompareSlider("watermark-pdf")).toBe(true);
  });

  it("resolves platform kind and custom worker auth overrides cleanly", () => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, "window", {
      value: {
        location: { protocol: "http:", hostname: "localhost" },
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => store.set(k, v),
          removeItem: (k: string) => store.delete(k),
        },
      },
      configurable: true,
    });

    expect(getPlatformKind()).toBe("web");
    setCustomWorkerConfig("http://192.168.1.50:8000/", "lan-secret-123");
    expect(resolveRuntimeApiBaseUrl()).toBe("http://192.168.1.50:8000");
    expect(getWorkerAuthHeaders()).toEqual({ "X-FormaKnot-Token": "lan-secret-123" });
    expect(appendWorkerTokenQuery("http://192.168.1.50:8000/api/v1/jobs/j1/events")).toBe(
      "http://192.168.1.50:8000/api/v1/jobs/j1/events?token=lan-secret-123",
    );
    setCustomWorkerConfig(null, null);
    expect(getWorkerAuthHeaders()).toEqual({});
    expect(resolveRuntimeApiBaseUrl()).toBe("http://localhost:8000");
  });

  it("translates technical worker, encryption, and network errors into layperson guidance", () => {
    const netId = formatUserFriendlyError(
      new Error("Network request to local worker failed."),
      "id"
    );
    expect(netId).not.toContain("Network request");
    expect(netId).not.toContain("local worker");
    expect(netId.toLowerCase()).toContain("terhubung");

    const lockedId = formatUserFriendlyError(
      { code: "pdf_password_required", message: "document closed or encrypted" },
      "id"
    );
    expect(lockedId).toContain("terkunci kata sandi");
    expect(lockedId).toContain("Buka Kunci PDF");

    const wrongPwEn = formatUserFriendlyError(new Error("Incorrect PDF password."), "en");
    expect(wrongPwEn.toLowerCase()).toContain("password");
    expect(wrongPwEn.toLowerCase()).toContain("does not match");

    const raw500 = formatUserFriendlyError(new Error("Worker error (500)"), "id");
    expect(raw500).not.toContain("500");
    expect(raw500).not.toContain("Worker error");

    const tarNotice = formatUserFriendlyError(
      new Error("On-device archive optimizer supports .zip archives cleanly."),
      "id"
    );
    expect(tarNotice).toContain(".zip");
    expect(tarNotice).toContain("Privasi");

    const wasmNetErr = formatUserFriendlyError(
      new Error("FFmpeg WASM network download failed: offline"),
      "id"
    );
    expect(wasmNetErr.toLowerCase()).toContain("internet");
  });

  it("auto-detects Capacitor Android with no custom Worker as local-only without hitting localhost", async () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as unknown as { window?: unknown }).window;
    const prevFetch = globalThis.fetch;
    let fetchCalls = 0;

    Object.defineProperty(globalThis, "window", {
      value: {
        location: { origin: "https://localhost", hostname: "localhost" },
        Capacitor: { isNativePlatform: () => true },
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => store.set(k, v),
          removeItem: (k: string) => store.delete(k),
        },
      },
      configurable: true,
    });

    globalThis.fetch = (async () => {
      fetchCalls += 1;
      return new Response(JSON.stringify({ status: "ok" }), { status: 200 });
    }) as typeof fetch;

    try {
      expect(getPlatformKind()).toBe("capacitor");
      expect(hasConfiguredWorkerEndpoint()).toBe(false);
      expect(await probeWorkerAvailability()).toBe(false);
      expect(fetchCalls).toBe(0);

      setCustomWorkerConfig("http://192.168.1.99:8000", "tok-123");
      expect(hasConfiguredWorkerEndpoint()).toBe(true);
      expect(await probeWorkerAvailability()).toBe(true);
      expect(fetchCalls).toBe(1);
    } finally {
      setCustomWorkerConfig(null, null);
      setCachedWorkerReachable(true);
      globalThis.fetch = prevFetch;
      if (prevWindow === undefined) {
        delete (globalThis as unknown as { window?: unknown }).window;
      } else {
        Object.defineProperty(globalThis, "window", { value: prevWindow, configurable: true });
      }
    }
  });

  it("exposes 65 browser/hybrid tools on mobile and leaves only 10 server-exclusive tools", () => {
    const onDeviceTools = TOOLS_REGISTRY.filter((t) => t.executionMode !== "server");
    const serverOnlyTools = TOOLS_REGISTRY.filter((t) => t.executionMode === "server");
    expect(onDeviceTools.length).toBe(65);
    expect(serverOnlyTools.length).toBe(10);
    expect(serverOnlyTools.map((t) => t.slug)).toEqual([
      "word-to-pdf",
      "excel-to-pdf",
      "ppt-to-pdf",
      "pdf-to-word",
      "pdf-to-excel",
      "pdf-to-ppt",
      "protect-pdf",
      "unlock-pdf",
      "redact-search-pdf",
      "fix-hairlines-pdf",
    ]);
  });

  it("runs extended on-device PDF, form, text-to-PDF, eBook, ZIP, and multi-step pipeline engines", async () => {
    // 1. Create a 2-page source PDF with AcroForm field
    const srcDoc = await PDFDocument.create();
    const p1 = srcDoc.addPage([400, 600]);
    const p2 = srcDoc.addPage([400, 600]);
    p1.drawText("Page One", { x: 40, y: 540, size: 16 });
    p2.drawText("Page Two", { x: 40, y: 540, size: 16 });
    const form = srcDoc.getForm();
    const tf = form.createTextField("applicant_name");
    tf.addToPage(p1, { x: 40, y: 460, width: 160, height: 24 });
    const srcPdfBytes = await srcDoc.save();
    const pdfFile = new File([new Uint8Array(srcPdfBytes)], "sample.pdf", {
      type: "application/pdf",
    });

    // 2. Page numbering & 2-up layout
    const numberedBlob = await addPageNumbersInBrowser(pdfFile, {
      position: "bottom-center",
      template: "{page}/{total}",
      startNum: 1,
      fontSize: 10,
      colorHex: "#1E293B",
      marginPt: 20,
    });
    const numberedDoc = await PDFDocument.load(await numberedBlob.arrayBuffer());
    expect(numberedDoc.getPageCount()).toBe(2);

    const nupBlob = await layoutPdfInBrowser(pdfFile, {
      cropLeftPt: 10,
      cropRightPt: 10,
      cropTopPt: 10,
      cropBottomPt: 10,
      nup: 2,
      pageSize: "A4",
    });
    const nupDoc = await PDFDocument.load(await nupBlob.arrayBuffer());
    expect(nupDoc.getPageCount()).toBe(1);

    // 3. AcroForm inspection & fill
    const inspected = await inspectPdfFormsInBrowser(pdfFile);
    expect(inspected.field_count).toBe(1);
    expect(inspected.fields[0].name).toBe("applicant_name");
    const filledBlob = await fillPdfFormsInBrowser(
      pdfFile,
      { applicant_name: "FormaKnot User" },
      false
    );
    const filledCheck = await inspectPdfFormsInBrowser(
      new File([filledBlob], "filled.pdf", { type: "application/pdf" })
    );
    expect(filledCheck.fields[0].value).toBe("FormaKnot User");

    // 4. Text/Markdown -> PDF & Markdown <-> EPUB <-> TXT
    const mdFile = new File(["# Release Notes\n\nAll features work on-device."], "notes.md", {
      type: "text/markdown",
    });
    const mdPdfBlob = await textDocumentToPdfInBrowser(mdFile, {
      pageSize: "A4",
      orientation: "portrait",
      marginMm: 16,
    });
    const mdPdfDoc = await PDFDocument.load(await mdPdfBlob.arrayBuffer());
    expect(mdPdfDoc.getPageCount()).toBeGreaterThanOrEqual(1);

    const epubOut = await ebookConvertInBrowser(mdFile, "epub");
    expect(epubOut.filename).toBe("notes.epub");
    const epubBackToTxt = await ebookConvertInBrowser(
      new File([epubOut.blob], epubOut.filename, { type: "application/epub+zip" }),
      "txt"
    );
    expect(epubBackToTxt.textPreview).toContain("All features work on-device.");

    // 5. ZIP packing & Multi-step client Pipeline
    const zipBlob = await packZipInBrowser([pdfFile, mdFile]);
    expect(zipBlob.size).toBeGreaterThan(100);

    const pipeRes = await runPipelineInBrowser([pdfFile], [
      {
        id: "s0",
        operation: "images_to_pdf",
        params: { page_size: "A4" },
      },
      {
        id: "s0b",
        operation: "organize_pdf",
        params: { rotate_deg: 90, page_range: "all" },
      },
      {
        id: "s1",
        operation: "page_numbers_pdf",
        params: { position: "bottom-center", start_num: 1 },
      },
      {
        id: "s2",
        operation: "watermark_pdf",
        params: { text: "FORMA", opacity: 0.25 },
      },
      {
        id: "s3",
        operation: "pack_archive",
        params: {},
      },
    ]);
    expect(pipeRes.filename).toBe("formaknot_bundle.zip");
    expect(pipeRes.engineUsed).toBe("browser-on-device-pipeline");
    expect(pipeRes.pipelineReport?.length).toBe(5);
    expect(pipeRes.pipelineReport?.[0].notes).toBe("pdf pass-through");
  });

  it("separates Android Save-to-Folder (SAF) from direct Share Sheet exports", async () => {
    const prevWindow = (globalThis as unknown as { window?: unknown }).window;
    const prevCustomEvent = globalThis.CustomEvent;
    const listeners = new Map<string, Set<(e: unknown) => void>>();
    let saveCalls = 0;
    let shareCalls = 0;
    let savedTree = "";

    const dispatchMockEvent = (type: string, detail: unknown) => {
      const evt = { type, detail };
      listeners.get(type)?.forEach((fn) => fn(evt));
      return true;
    };

    Object.defineProperty(globalThis, "window", {
      value: {
        addEventListener: (t: string, fn: (e: unknown) => void) => {
          if (!listeners.has(t)) listeners.set(t, new Set());
          listeners.get(t)!.add(fn);
        },
        removeEventListener: (t: string, fn: (e: unknown) => void) => {
          listeners.get(t)?.delete(fn);
        },
        dispatchEvent: (e: { type: string; detail?: unknown }) =>
          dispatchMockEvent(e.type, e.detail),
        Capacitor: {
          isNativePlatform: () => true,
          Plugins: {
            Filesystem: {
              writeFile: async (opts: { path: string }) => ({
                uri: `file:///data/user/0/id.iwnots.formaknot/cache/${opts.path}`,
              }),
            },
            Share: {
              share: async () => {
                shareCalls += 1;
                return {};
              },
            },
          },
        },
        FormaKnotAndroid: {
          getDefaultSaveFolderJson: () => savedTree,
          pickDefaultSaveFolder: () => {
            savedTree = JSON.stringify({
              uri: "content://com.android.externalstorage.documents/tree/primary%3ADownload%2FFormaKnot",
              label: "Download/FormaKnot",
            });
            dispatchMockEvent("formaknot:android-folder-changed", JSON.parse(savedTree));
          },
          clearDefaultSaveFolder: () => {
            savedTree = "";
            dispatchMockEvent("formaknot:android-folder-changed", {});
          },
          saveFileToUserLocation: (_uri: string, suggestedName: string) => {
            saveCalls += 1;
            dispatchMockEvent("formaknot:android-save-result", {
              status: "saved",
              name: suggestedName,
              folder: "Download/FormaKnot",
            });
          },
        },
      },
      configurable: true,
    });

    try {
      expect(inferExportMimeType(new Blob(["%PDF"]), "doc.pdf")).toBe("application/pdf");
      expect(getAndroidDefaultSaveFolder()).toBeNull();

      const folder = await pickAndroidDefaultSaveFolder();
      expect(folder?.label).toBe("Download/FormaKnot");
      expect(getAndroidDefaultSaveFolder()?.label).toBe("Download/FormaKnot");

      const pdfBlob = new Blob(["%PDF-1.4"], { type: "application/pdf" });
      const saveOutcome = await saveExportedBlob(pdfBlob, "laporan.pdf");
      expect(saveOutcome).toEqual({
        status: "saved",
        filename: "laporan.pdf",
        folder: "Download/FormaKnot",
        message: undefined,
      });
      expect(saveCalls).toBe(1);
      expect(shareCalls).toBe(0);

      const shareOutcome = await shareExportedBlob(pdfBlob, "laporan.pdf");
      expect(shareOutcome).toEqual({ status: "shared", filename: "laporan.pdf" });
      expect(shareCalls).toBe(1);
      expect(saveCalls).toBe(1);

      clearAndroidDefaultSaveFolder();
      expect(getAndroidDefaultSaveFolder()).toBeNull();
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as unknown as { window?: unknown }).window;
      } else {
        Object.defineProperty(globalThis, "window", { value: prevWindow, configurable: true });
      }
      if (prevCustomEvent !== undefined) {
        globalThis.CustomEvent = prevCustomEvent;
      }
    }
  });
});

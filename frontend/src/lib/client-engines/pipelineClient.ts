import type { WorkerProcessedResult } from "@/lib/api/client";
import type { StepConfig } from "@/components/pipeline/pipelineCatalog";
import { optimizeZipInBrowser, packZipInBrowser } from "./archiveClient";
import { DEFAULT_SPEC, planJob } from "@/lib/print/plan";
import { prepareSources, renderPlan } from "@/lib/print/render";
import { specForTask, type PrintTask } from "@/lib/print/extras";
import { convertTabularInBrowser, ebookConvertInBrowser, textDocumentToPdfInBrowser } from "./dataClient";
import {
  faviconPackInBrowser,
  processImageInBrowser,
  removeBackgroundInBrowser,
  stripImageMetadataInBrowser,
} from "./imageClient";
import { processMediaInBrowser } from "./mediaClient";
import { runOcrInBrowser } from "./ocrClient";
import {
  imagesToPdfInBrowser,
  mergePdfsInBrowser,
  repositionPdfInBrowser,
  splitPdfInBrowser,
  stripPdfMetadataInBrowser,
  watermarkPdfInBrowser,
} from "./pdfClient";
import {
  addPageNumbersInBrowser,
  compressPdfInBrowser,
  extractPdfTextInBrowser,
  layoutPdfInBrowser,
  pdfToImagesInBrowser,
  upscalePdfInBrowser,
} from "./pdfExtendedClient";

function toFile(blob: Blob, name: string): File {
  return new File([blob], name, { type: blob.type || "application/octet-stream" });
}

function stemOf(name: string): string {
  return name.replace(/\.[^.]+$/, "");
}

function extOf(name: string): string {
  return name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
}

export async function runPipelineInBrowser(
  files: File[],
  steps: StepConfig[],
  onProgress?: (info: { percent: number; stage: "processing" | "done" }) => void
): Promise<WorkerProcessedResult> {
  if (files.length === 0) {
    throw new Error("Please select at least one input file.");
  }
  if (steps.length === 0) {
    throw new Error("Pipeline must contain at least one step.");
  }

  const originalBytes = files.reduce((sum, f) => sum + f.size, 0);
  let currentFiles = [...files];
  const report: NonNullable<WorkerProcessedResult["pipelineReport"]> = [];

  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    const p = step.params || {};
    const stepIn = currentFiles.reduce((s, f) => s + f.size, 0);
    const t0 = performance.now();
    const nextFiles: File[] = [];
    let notes = "on-device";

    if (step.operation === "images_to_pdf") {
      const pdfInputs = currentFiles.filter((f) => extOf(f.name) === "pdf");
      const imgInputs = currentFiles.filter((f) => extOf(f.name) !== "pdf");
      const builtPdfs: File[] = [];
      if (imgInputs.length > 0) {
        const pdfBlob = await imagesToPdfInBrowser(imgInputs, {
          pageSize: (p.page_size as "A4" | "Letter" | "Legal") || "A4",
          marginMm: Number(p.margin_mm ?? 10),
        });
        builtPdfs.push(toFile(pdfBlob, `${stemOf(imgInputs[0].name)}.pdf`));
      }
      const combined = [...pdfInputs, ...builtPdfs];
      if (combined.length === 1) {
        nextFiles.push(combined[0]);
      } else {
        const merged = await mergePdfsInBrowser(combined);
        nextFiles.push(toFile(merged, `${stemOf(currentFiles[0].name)}.pdf`));
      }
      if (imgInputs.length === 0) {
        notes = "pdf pass-through";
      }
    } else if (step.operation === "organize_pdf") {
      const rot = Number(p.rotate_deg ?? 90);
      const validRot = ([0, 90, 180, 270].includes(rot) ? rot : 90) as 0 | 90 | 180 | 270;
      for (const f of currentFiles) {
        const out = await repositionPdfInBrowser(f, {
          offsetXPt: 0,
          offsetYPt: 0,
          scalePercent: 100,
          rotateDeg: validRot,
          targetPageSize: "original",
          orientation: "auto",
          align: "center",
          mirrorEvenPages: false,
          pageRange: String(p.page_range || "all"),
        });
        nextFiles.push(toFile(out, `${stemOf(f.name)}_rotated.pdf`));
      }
    } else if (step.operation === "merge_pdf") {
      const merged =
        currentFiles.length >= 2
          ? await mergePdfsInBrowser(currentFiles)
          : new Blob([await currentFiles[0].arrayBuffer()], { type: "application/pdf" });
      nextFiles.push(toFile(merged, "formaknot_merged.pdf"));
    } else if (step.operation === "split_pdf") {
      const rawRange = String(p.page_range || "").trim();
      for (const f of currentFiles) {
        const parts = await splitPdfInBrowser(f, {
          pageRange: !rawRange || rawRange.toLowerCase() === "all" ? undefined : rawRange,
          everyN: Math.max(1, Number(p.every_n ?? 1)),
        });
        parts.forEach((part) => nextFiles.push(toFile(part.blob, part.name)));
      }
    } else if (step.operation === "compress_pdf") {
      for (const f of currentFiles) {
        const res = await compressPdfInBrowser(f, {
          mode: (p.mode as "basic" | "strong" | "target_size" | "custom") || "strong",
          targetBytes: p.target_bytes ? Number(p.target_bytes) : null,
          dpi: p.dpi ? Number(p.dpi) : undefined,
          quality: p.image_quality ? Number(p.image_quality) : undefined,
          grayscale: Boolean(p.grayscale),
          stripMetadata: Boolean(p.strip_metadata),
        });
        nextFiles.push(toFile(res.blob, `${stemOf(f.name)}_compressed.pdf`));
        notes = res.engineUsed;
      }
    } else if (step.operation === "upscale_pdf") {
      for (const f of currentFiles) {
        const out = await upscalePdfInBrowser(f, {
          targetDpi: Number(p.target_dpi ?? 240),
          scaleFactor: Number(p.scale_factor ?? 1.5),
          enhanceContrast: p.enhance_contrast !== false,
        });
        nextFiles.push(toFile(out, `${stemOf(f.name)}_upscaled.pdf`));
      }
    } else if (step.operation === "watermark_pdf") {
      for (const f of currentFiles) {
        const out = await watermarkPdfInBrowser(f, {
          text: String(p.text || "CONFIDENTIAL"),
          opacity: Number(p.opacity ?? 0.3),
          angle: Number(p.angle ?? 45),
          fontSize: Number(p.font_size ?? 42),
          colorHex: String(p.color_hex || "#2563EB"),
          position: (p.position as "center" | "tiled" | "top-right" | "bottom-right") || "center",
          pages: String(p.pages || "all"),
        });
        nextFiles.push(toFile(out, `${stemOf(f.name)}_watermarked.pdf`));
      }
    } else if (step.operation === "page_numbers_pdf") {
      for (const f of currentFiles) {
        const out = await addPageNumbersInBrowser(f, {
          position:
            (p.position as "bottom-center" | "bottom-right" | "bottom-left" | "top-right") ||
            "bottom-center",
          template: String(p.template || "{page} / {total}"),
          startNum: Number(p.start_num ?? 1),
          fontSize: Number(p.font_size ?? 11),
          colorHex: String(p.color_hex || "#334155"),
          marginPt: Number(p.margin_pt ?? 22),
        });
        nextFiles.push(toFile(out, `${stemOf(f.name)}_numbered.pdf`));
      }
    } else if (step.operation === "pdf_layout") {
      for (const f of currentFiles) {
        const out = await layoutPdfInBrowser(f, {
          cropLeftPt: Number(p.crop_left_pt ?? 0),
          cropRightPt: Number(p.crop_right_pt ?? 0),
          cropTopPt: Number(p.crop_top_pt ?? 0),
          cropBottomPt: Number(p.crop_bottom_pt ?? 0),
          nup: Number(p.nup ?? 1) === 2 ? 2 : Number(p.nup ?? 1) === 4 ? 4 : 1,
          pageSize: p.page_size === "Letter" ? "Letter" : "A4",
        });
        nextFiles.push(toFile(out, `${stemOf(f.name)}_layout.pdf`));
      }
    } else if (step.operation === "print_impose") {
      const tasks: PrintTask[] = ["booklet", "nup", "step", "cutstack", "tile", "marks"];
      const task = tasks.includes(p.task as PrintTask) ? (p.task as PrintTask) : "booklet";
      const base = specForTask(task, DEFAULT_SPEC);
      const bleedMm = Math.min(20, Math.max(0, Number(p.bleed_mm ?? 0)));
      const spec = {
        ...base,
        sheet: { ...base.sheet, size: String(p.sheet || base.sheet.size) },
        bleed: { mm: bleedMm, generate: bleedMm > 0 ? ("mirror" as const) : ("none" as const) },
        marks: { ...base.marks, crop: Boolean(p.crop_marks) },
      };
      for (const f of currentFiles) {
        const prepared = await prepareSources([{ name: f.name, bytes: await f.arrayBuffer() }], spec);
        const plan = planJob(spec, prepared.pages, stemOf(f.name));
        const out = new Blob([(await renderPlan(plan, prepared.doc)).slice().buffer], { type: "application/pdf" });
        nextFiles.push(toFile(out, `${stemOf(f.name)}_${task}.pdf`));
      }
    } else if (step.operation === "reposition_pdf") {
      for (const f of currentFiles) {
        const out = await repositionPdfInBrowser(f, {
          offsetXPt: Number(p.offset_x_pt ?? 0),
          offsetYPt: Number(p.offset_y_pt ?? 0),
          scalePercent: Number(p.scale_percent ?? 100),
          rotateDeg: ([0, 90, 180, 270].includes(Number(p.rotate_deg)) ? Number(p.rotate_deg) : 0) as
            | 0
            | 90
            | 180
            | 270,
          targetPageSize:
            (p.target_page_size as "original" | "A4" | "Letter" | "Legal") || "original",
          orientation: (p.orientation as "auto" | "portrait" | "landscape") || "auto",
          align:
            (p.align as
              | "custom"
              | "center"
              | "top-left"
              | "top-right"
              | "bottom-left"
              | "bottom-right") || "center",
          mirrorEvenPages: Boolean(p.mirror_even_pages),
          pageRange: String(p.page_range || "all"),
        });
        nextFiles.push(toFile(out, `${stemOf(f.name)}_repositioned.pdf`));
      }
    } else if (step.operation === "pdf_to_images") {
      for (const f of currentFiles) {
        const zipBlob = await pdfToImagesInBrowser(f, {
          format: (p.fmt as "png" | "jpg" | "webp") || "png",
          dpi: Number(p.dpi ?? 150),
          pageRange: String(p.page_range || "all"),
          upscaleFactor: Number(p.upscale_factor ?? 1),
        });
        nextFiles.push(toFile(zipBlob, `${stemOf(f.name)}_pages.zip`));
      }
    } else if (step.operation === "convert_image") {
      for (const f of currentFiles) {
        const fmt = (p.output_format as "webp" | "jpg" | "png" | "avif") || "webp";
        const res = await processImageInBrowser(f, {
          outputFormat: ["webp", "jpg", "png", "avif"].includes(fmt) ? fmt : "webp",
          mode: (p.mode as "balanced" | "strong" | "target_size" | "custom") || "balanced",
          quality: Number(p.quality ?? 85),
          targetBytes: p.target_bytes ? Number(p.target_bytes) : undefined,
          upscaleFactor: Number(p.upscale_factor ?? 1),
          sharpenAmount: Number(p.sharpen_amount ?? 0.65),
        });
        nextFiles.push(toFile(res.blob, res.filename));
      }
    } else if (step.operation === "remove_background") {
      for (const f of currentFiles) {
        const res = await removeBackgroundInBrowser(f, {
          bgMode: (p.bg_mode as "transparent" | "solid" | "blur") || "transparent",
          bgColorHex: String(p.bg_color_hex || "#FFFFFF"),
          bgBlurRadius: Number(p.bg_blur_radius ?? 18),
          featherPx: Number(p.feather_px ?? 1),
          outputFormat: (p.output_format as "png" | "webp" | "jpg") || "png",
        });
        nextFiles.push(toFile(res.blob, res.filename));
      }
    } else if (step.operation === "generate_favicon") {
      for (const f of currentFiles) {
        const out = await faviconPackInBrowser(f, {
          appName: String(p.app_name || "FormaKnot App"),
          shortName: String(p.short_name || "FormaKnot"),
          themeColor: String(p.theme_color || "#2563EB"),
          backgroundColor: String(p.background_color || "#FFFFFF"),
        });
        nextFiles.push(toFile(out, "formaknot_favicon_pack.zip"));
      }
    } else if (step.operation === "strip_metadata") {
      for (const f of currentFiles) {
        if (extOf(f.name) === "pdf") {
          const clean = await stripPdfMetadataInBrowser(f);
          nextFiles.push(toFile(clean, `${stemOf(f.name)}_clean.pdf`));
        } else {
          const clean = await stripImageMetadataInBrowser(f);
          nextFiles.push(toFile(clean.blob, clean.filename));
        }
      }
    } else if (step.operation === "pack_archive") {
      const zipped = await packZipInBrowser(currentFiles);
      nextFiles.push(toFile(zipped, "formaknot_bundle.zip"));
    } else if (step.operation === "optimize_archive") {
      for (const f of currentFiles) {
        const opt = await optimizeZipInBrowser(f, {
          imageQuality: Number(p.image_quality ?? 80),
          convertImagesTo: (p.convert_images_to as "keep" | "webp" | "jpg" | "png") || "webp",
          upscaleFactor: Number(p.upscale_factor ?? 1),
        });
        nextFiles.push(toFile(opt, `${stemOf(f.name)}_optimized.zip`));
      }
    } else if (step.operation === "ocr_extract") {
      for (const f of currentFiles) {
        const txt = await runOcrInBrowser(
          f,
          (p.language as "eng" | "ind" | "eng+ind") || "eng+ind"
        );
        nextFiles.push(
          toFile(new Blob([txt], { type: "text/plain" }), `${stemOf(f.name)}_ocr.txt`)
        );
      }
    } else if (step.operation === "to_pdf") {
      for (const f of currentFiles) {
        const out = await textDocumentToPdfInBrowser(f, {
          pageSize: (p.page_size as "A4" | "Letter" | "Legal") || "A4",
          orientation: p.orientation === "landscape" ? "landscape" : "portrait",
          marginMm: Number(p.margin_mm ?? 15),
        });
        nextFiles.push(toFile(out, `${stemOf(f.name)}.pdf`));
      }
    } else if (step.operation === "convert_document") {
      const target = String(p.target_format || "md").toLowerCase();
      for (const f of currentFiles) {
        const ext = extOf(f.name);
        if (ext === "pdf" && (target === "txt" || target === "md" || target === "html")) {
          const res = await extractPdfTextInBrowser(f, target, String(p.page_range || "all"));
          nextFiles.push(toFile(res.blob, res.filename));
        } else if (ext === "epub" || target === "epub") {
          const res = await ebookConvertInBrowser(f, target);
          nextFiles.push(toFile(res.blob, res.filename));
        } else if ((ext === "csv" || ext === "json") && (target === "csv" || target === "json" || target === "md")) {
          const res = await convertTabularInBrowser(f, target);
          nextFiles.push(toFile(res.blob, res.filename));
        } else {
          throw new Error(
            "Konversi dokumen Word/Excel/PPTX membutuhkan Worker PC/Docker. Hubungkan Worker di menu Privasi."
          );
        }
      }
    } else if (step.operation === "process_media") {
      for (const f of currentFiles) {
        const res = await processMediaInBrowser(f, {
          outputFormat: String(p.output_format || "mp3"),
          crf: p.crf ? Number(p.crf) : 26,
          audioBitrateKbps: p.audio_bitrate_kbps ? Number(p.audio_bitrate_kbps) : 192,
          resolution: p.resolution ? String(p.resolution) : "keep",
          upscaleFactor: p.upscale_factor ? Number(p.upscale_factor) : 1,
          audioSampleRate: p.audio_sample_rate ? Number(p.audio_sample_rate) : 44100,
          audioEnhance: Boolean(p.audio_enhance),
        });
        nextFiles.push(toFile(res.blob, res.filename));
      }
    } else {
      throw new Error(
        `Langkah "${step.operation}" membutuhkan layanan Worker (hubungkan Worker PC/Docker di halaman Privasi).`
      );
    }

    const stepOut = nextFiles.reduce((s, f) => s + f.size, 0);
    report.push({
      step_index: i + 1,
      operation: step.operation,
      input_bytes: stepIn,
      output_bytes: stepOut,
      duration_ms: Math.round(performance.now() - t0),
      notes,
    });
    currentFiles = nextFiles;
    onProgress?.({
      percent: Math.min(96, Math.round(((i + 1) / steps.length) * 95)),
      stage: "processing",
    });
  }

  let finalBlob: Blob;
  let finalName: string;
  if (currentFiles.length === 1) {
    finalBlob = currentFiles[0];
    finalName = currentFiles[0].name;
  } else {
    finalBlob = await packZipInBrowser(currentFiles);
    finalName = "formaknot_pipeline_outputs.zip";
  }

  onProgress?.({ percent: 100, stage: "done" });
  const saved = Math.max(0, originalBytes - finalBlob.size);
  return {
    blob: finalBlob,
    filename: finalName,
    originalBytes,
    outputBytes: finalBlob.size,
    savedPercent: originalBytes > 0 ? Number(((saved / originalBytes) * 100).toFixed(2)) : 0,
    targetReached: null,
    engineUsed: "browser-on-device-pipeline",
    pipelineReport: report,
  };
}

"use client";

import type { StepConfig } from "./pipelineCatalog";

export function PipelineStepParamsEditor({
  step,
  onUpdateParam,
}: {
  step: StepConfig;
  onUpdateParam: (id: string, key: string, value: unknown) => void;
}) {
  const op = step.operation;
  const p = step.params;

  if (op === "compress_pdf") {
    return (
      <div className="mt-2 grid grid-cols-2 gap-2">
        <select
          value={String(p.mode || "strong")}
          onChange={(e) => onUpdateParam(step.id, "mode", e.target.value)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="basic">Basic</option>
          <option value="strong">Strong</option>
          <option value="target_size">Target Size</option>
        </select>
        <input
          type="number"
          value={Math.round(Number(p.target_bytes || 512000) / 1024)}
          onChange={(e) => onUpdateParam(step.id, "target_bytes", Math.max(10, Number(e.target.value)) * 1024)}
          placeholder="Target KB"
          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
        />
      </div>
    );
  }

  if (op === "split_pdf") {
    return (
      <div className="mt-2 grid grid-cols-2 gap-2">
        <input
          type="text"
          value={String(p.page_range ?? "all")}
          onChange={(e) => onUpdateParam(step.id, "page_range", e.target.value)}
          placeholder="Pages (e.g. 1-3 or all)"
          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
        />
        <input
          type="number"
          min={1}
          value={Number(p.every_n || 1)}
          onChange={(e) => onUpdateParam(step.id, "every_n", Math.max(1, Number(e.target.value) || 1))}
          placeholder="Split every N pages"
          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
        />
      </div>
    );
  }

  if (op === "organize_pdf") {
    return (
      <div className="mt-2 grid grid-cols-2 gap-2">
        <select
          value={Number(p.rotate_deg ?? 90)}
          onChange={(e) => onUpdateParam(step.id, "rotate_deg", Number(e.target.value))}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value={90}>Rotate 90° CW</option>
          <option value={180}>Rotate 180°</option>
          <option value={270}>Rotate 270° CCW</option>
          <option value={0}>Keep Rotation (Subset Only)</option>
        </select>
        <input
          type="text"
          value={String(p.page_range ?? "all")}
          onChange={(e) => onUpdateParam(step.id, "page_range", e.target.value)}
          placeholder="Pages (e.g. 1-3, all)"
          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
        />
      </div>
    );
  }

  if (op === "watermark_pdf") {
    return (
      <div className="mt-2 space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            value={String(p.text || "DRAFT")}
            onChange={(e) => onUpdateParam(step.id, "text", e.target.value)}
            placeholder="Watermark text"
            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
          />
          <select
            value={String(p.position || "center")}
            onChange={(e) => onUpdateParam(step.id, "position", e.target.value)}
            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="center">Center</option>
            <option value="tiled">Tiled Grid</option>
            <option value="top-right">Top Right</option>
            <option value="bottom-right">Bottom Right</option>
          </select>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <input
            type="number"
            min={8}
            max={160}
            value={Number(p.font_size || 42)}
            onChange={(e) => onUpdateParam(step.id, "font_size", Number(e.target.value) || 42)}
            aria-label="Watermark font size"
            placeholder="Size pt"
            className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
          />
          <input
            type="number"
            min={-180}
            max={180}
            value={Number(p.angle ?? 45)}
            onChange={(e) => onUpdateParam(step.id, "angle", Number(e.target.value) || 0)}
            aria-label="Watermark angle"
            placeholder="Angle °"
            className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
          />
          <input
            type="color"
            value={String(p.color_hex || "#2563EB")}
            onChange={(e) => onUpdateParam(step.id, "color_hex", e.target.value)}
            aria-label="Watermark color"
            className="h-7 w-full cursor-pointer rounded border border-slate-300 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
      </div>
    );
  }

  if (op === "page_numbers_pdf") {
    return (
      <div className="mt-2 grid grid-cols-3 gap-2">
        <select
          value={String(p.position || "bottom-center")}
          onChange={(e) => onUpdateParam(step.id, "position", e.target.value)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="bottom-center">Bottom Center</option>
          <option value="bottom-right">Bottom Right</option>
          <option value="bottom-left">Bottom Left</option>
          <option value="top-right">Top Right</option>
        </select>
        <input
          type="text"
          value={String(p.template || "{page} / {total}")}
          onChange={(e) => onUpdateParam(step.id, "template", e.target.value)}
          placeholder="{page} / {total}"
          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
        />
        <input
          type="number"
          min={7}
          max={36}
          value={Number(p.font_size || 11)}
          onChange={(e) => onUpdateParam(step.id, "font_size", Number(e.target.value) || 11)}
          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
        />
      </div>
    );
  }

  if (op === "print_impose") {
    const field = "rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900";
    return (
      <div className="mt-2 grid grid-cols-2 gap-2">
        <select value={String(p.task || "booklet")} onChange={(e) => onUpdateParam(step.id, "task", e.target.value)} className={field} aria-label="Print task">
          <option value="booklet">Booklet (saddle-stitch)</option>
          <option value="nup">Auto layout (N-up)</option>
          <option value="step">Step &amp; repeat</option>
          <option value="cutstack">Cut &amp; stack</option>
          <option value="tile">Poster tiling</option>
          <option value="marks">Crop marks &amp; bleed</option>
        </select>
        <select value={String(p.sheet || "A4")} onChange={(e) => onUpdateParam(step.id, "sheet", e.target.value)} className={field} aria-label="Sheet size">
          {["auto", "A3", "A3+", "A4", "A5", "SRA3", "Letter", "Legal", "Tabloid"].map((s) => (
            <option key={s} value={s}>
              {s === "auto" ? "Auto sheet" : s}
            </option>
          ))}
        </select>
        <input
          type="number"
          min={0}
          max={10}
          step={0.5}
          value={Number(p.bleed_mm ?? 0)}
          onChange={(e) => onUpdateParam(step.id, "bleed_mm", Math.max(0, Number(e.target.value) || 0))}
          aria-label="Bleed (mm)"
          placeholder="Bleed mm"
          className={`${field} font-mono`}
        />
        <label className="flex items-center gap-1.5 text-xs">
          <input type="checkbox" checked={Boolean(p.crop_marks)} onChange={(e) => onUpdateParam(step.id, "crop_marks", e.target.checked)} />
          Crop marks
        </label>
      </div>
    );
  }

  if (op === "pdf_layout") {
    return (
      <div className="mt-2 grid grid-cols-3 gap-2">
        <select
          value={Number(p.nup || 2)}
          onChange={(e) => onUpdateParam(step.id, "nup", Number(e.target.value))}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value={1}>1-Up (Crop Only)</option>
          <option value={2}>2-Up Sheet</option>
          <option value={4}>4-Up Grid</option>
        </select>
        <select
          value={String(p.page_size || "A4")}
          onChange={(e) => onUpdateParam(step.id, "page_size", e.target.value)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="A4">A4</option>
          <option value="Letter">Letter</option>
        </select>
        <input
          type="number"
          min={0}
          max={150}
          value={Number(p.crop_top_pt || 0)}
          onChange={(e) => {
            const val = Number(e.target.value) || 0;
            onUpdateParam(step.id, "crop_top_pt", val);
            onUpdateParam(step.id, "crop_bottom_pt", val);
          }}
          placeholder="Crop V (pt)"
          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
        />
      </div>
    );
  }

  if (op === "reposition_pdf") {
    return (
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <input
          type="number"
          min={-600}
          max={600}
          value={Number(p.offset_x_pt ?? 0)}
          onChange={(e) => onUpdateParam(step.id, "offset_x_pt", Number(e.target.value) || 0)}
          placeholder="Offset X (pt)"
          aria-label="Reposition offset X"
          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
        />
        <input
          type="number"
          min={-600}
          max={600}
          value={Number(p.offset_y_pt ?? 0)}
          onChange={(e) => onUpdateParam(step.id, "offset_y_pt", Number(e.target.value) || 0)}
          placeholder="Offset Y (pt)"
          aria-label="Reposition offset Y"
          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
        />
        <input
          type="number"
          min={25}
          max={200}
          value={Number(p.scale_percent ?? 100)}
          onChange={(e) => onUpdateParam(step.id, "scale_percent", Number(e.target.value) || 100)}
          placeholder="Scale (%)"
          aria-label="Reposition scale percent"
          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
        />
        <select
          value={String(p.target_page_size || "original")}
          onChange={(e) => onUpdateParam(step.id, "target_page_size", e.target.value)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="original">Keep Size</option>
          <option value="A4">A4</option>
          <option value="Letter">Letter</option>
          <option value="Legal">Legal</option>
        </select>
      </div>
    );
  }

  if (op === "upscale_pdf") {
    return (
      <div className="mt-2 grid grid-cols-3 gap-2">
        <select
          value={Number(p.scale_factor || 2)}
          onChange={(e) => onUpdateParam(step.id, "scale_factor", Number(e.target.value))}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value={1.5}>1.5x HD</option>
          <option value={2}>2x Super-Res</option>
          <option value={3}>3x Ultra</option>
          <option value={4}>4x Max</option>
        </select>
        <select
          value={String(p.upscale_mode || "lanczos_sharp")}
          onChange={(e) => onUpdateParam(step.id, "upscale_mode", e.target.value)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="lanczos_sharp">Lanczos Sharp</option>
          <option value="detail_denoise">Denoise + Detail</option>
          <option value="pixel_art">Pixel Art</option>
        </select>
        <input
          type="number"
          min={150}
          max={600}
          value={Number(p.target_dpi || 300)}
          onChange={(e) => onUpdateParam(step.id, "target_dpi", Number(e.target.value) || 300)}
          placeholder="Target DPI"
          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
        />
      </div>
    );
  }

  if (op === "convert_document") {
    return (
      <div className="mt-2 grid grid-cols-3 gap-2">
        <select
          value={String(p.target_format || "docx")}
          onChange={(e) => onUpdateParam(step.id, "target_format", e.target.value)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs uppercase dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="docx">DOCX</option>
          <option value="xlsx">XLSX</option>
          <option value="pptx">PPTX</option>
          <option value="epub">EPUB</option>
          <option value="pdf">PDF</option>
          <option value="md">Markdown</option>
          <option value="html">HTML</option>
          <option value="csv">CSV</option>
          <option value="json">JSON</option>
          <option value="txt">TXT</option>
        </select>
        <select
          value={String(p.page_size || "A4")}
          onChange={(e) => onUpdateParam(step.id, "page_size", e.target.value)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="A4">A4</option>
          <option value="Letter">Letter</option>
          <option value="Legal">Legal</option>
        </select>
        <select
          value={String(p.orientation || "portrait")}
          onChange={(e) => onUpdateParam(step.id, "orientation", e.target.value)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="portrait">Portrait</option>
          <option value="landscape">Landscape</option>
        </select>
      </div>
    );
  }

  if (op === "ocr_extract") {
    return (
      <div className="mt-2 grid grid-cols-3 gap-2">
        <select
          value={String(p.language || "eng")}
          onChange={(e) => onUpdateParam(step.id, "language", e.target.value)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="eng">English (eng)</option>
          <option value="ind">Indonesian (ind)</option>
          <option value="eng+ind">EN + ID</option>
        </select>
        <select
          value={String(p.output_format || "searchable_pdf")}
          onChange={(e) => onUpdateParam(step.id, "output_format", e.target.value)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="searchable_pdf">Searchable PDF</option>
          <option value="docx">Word (DOCX)</option>
          <option value="md">Markdown (MD)</option>
          <option value="txt">Plain Text (TXT)</option>
        </select>
        <input
          type="number"
          min={100}
          max={300}
          value={Number(p.dpi || 200)}
          onChange={(e) => onUpdateParam(step.id, "dpi", Number(e.target.value) || 200)}
          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
        />
      </div>
    );
  }

  if (op === "pdf_to_images") {
    return (
      <div className="mt-2 grid grid-cols-3 gap-2">
        <select
          value={String(p.fmt || "png")}
          onChange={(e) => onUpdateParam(step.id, "fmt", e.target.value)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs uppercase dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="png">PNG</option>
          <option value="jpg">JPG</option>
          <option value="webp">WebP</option>
        </select>
        <input
          type="number"
          min={72}
          max={400}
          value={Number(p.dpi || 150)}
          onChange={(e) => onUpdateParam(step.id, "dpi", Number(e.target.value) || 150)}
          placeholder="DPI"
          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
        />
        <select
          value={Number(p.upscale_factor || 1)}
          onChange={(e) => onUpdateParam(step.id, "upscale_factor", Number(e.target.value))}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value={1}>1x</option>
          <option value={2}>2x Upscale</option>
          <option value={3}>3x Upscale</option>
        </select>
      </div>
    );
  }

  if (op === "convert_image") {
    return (
      <div className="mt-2 grid grid-cols-4 gap-2">
        <select
          value={String(p.output_format || "webp")}
          onChange={(e) => onUpdateParam(step.id, "output_format", e.target.value)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs uppercase dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="webp">WebP</option>
          <option value="png">PNG</option>
          <option value="jpg">JPG</option>
          <option value="avif">AVIF</option>
        </select>
        <input
          type="number"
          min={10}
          max={100}
          value={Number(p.quality || 82)}
          onChange={(e) => onUpdateParam(step.id, "quality", Number(e.target.value) || 82)}
          placeholder="Quality %"
          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
        />
        <select
          value={Number(p.upscale_factor || 1)}
          onChange={(e) => onUpdateParam(step.id, "upscale_factor", Number(e.target.value))}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value={1}>1x</option>
          <option value={2}>2x</option>
          <option value={3}>3x</option>
          <option value={4}>4x</option>
        </select>
        <input
          type="number"
          min={0}
          max={359}
          value={Number(p.rotate_deg || 0)}
          onChange={(e) => onUpdateParam(step.id, "rotate_deg", (Number(e.target.value) || 0) % 360)}
          placeholder="Rotate °"
          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
        />
      </div>
    );
  }

  if (op === "remove_background") {
    return (
      <div className="mt-2 grid grid-cols-3 gap-2">
        <select
          value={String(p.model || "auto")}
          onChange={(e) => onUpdateParam(step.id, "model", e.target.value)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="auto">Auto Neural</option>
          <option value="isnet-anime">Anime</option>
          <option value="u2net">Photo (u2net)</option>
          <option value="grabcut_fast">GrabCut Fast</option>
        </select>
        <select
          value={String(p.bg_mode || "transparent")}
          onChange={(e) => onUpdateParam(step.id, "bg_mode", e.target.value)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="transparent">Transparent</option>
          <option value="solid">Solid Color</option>
          <option value="blur">Blur BG</option>
        </select>
        <input
          type="color"
          value={String(p.bg_color_hex || "#FFFFFF")}
          onChange={(e) => onUpdateParam(step.id, "bg_color_hex", e.target.value)}
          aria-label="Step solid bg hex"
          className="h-7 w-full cursor-pointer rounded border border-slate-300 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900"
        />
      </div>
    );
  }

  if (op === "generate_favicon") {
    return (
      <div className="mt-2 grid grid-cols-2 gap-2">
        <input
          type="text"
          value={String(p.app_name || "FormaKnot App")}
          onChange={(e) => onUpdateParam(step.id, "app_name", e.target.value)}
          placeholder="PWA App Name"
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        />
        <input
          type="color"
          value={String(p.theme_color || "#2563EB")}
          onChange={(e) => onUpdateParam(step.id, "theme_color", e.target.value)}
          aria-label="Favicon theme color"
          className="h-7 w-full cursor-pointer rounded border border-slate-300 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900"
        />
      </div>
    );
  }

  if (op === "process_media") {
    return (
      <div className="mt-2 grid grid-cols-3 gap-2">
        <select
          value={String(p.output_format || "mp3")}
          onChange={(e) => onUpdateParam(step.id, "output_format", e.target.value)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs uppercase dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="mp3">MP3 Audio</option>
          <option value="wav">WAV Audio</option>
          <option value="flac">FLAC Audio</option>
          <option value="mp4">MP4 Video</option>
          <option value="webm">WebM Video</option>
          <option value="gif">Animated GIF</option>
        </select>
        <select
          value={String(p.resolution || "original")}
          onChange={(e) => onUpdateParam(step.id, "resolution", e.target.value)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="original">Orig Res</option>
          <option value="2160p">4K (2160p)</option>
          <option value="1440p">2K (1440p)</option>
          <option value="1080p">1080p</option>
          <option value="720p">720p</option>
        </select>
        <select
          value={Number(p.audio_sample_rate || 48000)}
          onChange={(e) => onUpdateParam(step.id, "audio_sample_rate", Number(e.target.value))}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value={0}>Orig Hz</option>
          <option value={48000}>48 kHz</option>
          <option value={96000}>96 kHz</option>
        </select>
      </div>
    );
  }

  if (op === "optimize_archive") {
    return (
      <div className="mt-2 grid grid-cols-2 gap-2">
        <select
          value={String(p.pdf_mode || "strong")}
          onChange={(e) => onUpdateParam(step.id, "pdf_mode", e.target.value)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="strong">PDF Strong</option>
          <option value="basic">PDF Basic</option>
          <option value="upscale">PDF HD Upscale</option>
          <option value="none">Skip PDFs</option>
        </select>
        <input
          type="number"
          min={20}
          max={100}
          value={Number(p.image_quality || 78)}
          onChange={(e) => onUpdateParam(step.id, "image_quality", Number(e.target.value) || 78)}
          placeholder="Img Quality %"
          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
        />
      </div>
    );
  }

  if (op === "pack_archive") {
    return (
      <input
        type="text"
        value={String(p.archive_name || "formaknot_bundle.zip")}
        onChange={(e) => onUpdateParam(step.id, "archive_name", e.target.value)}
        placeholder="bundle_name.zip"
        className="mt-2 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
      />
    );
  }

  if (op === "protect_pdf") {
    return (
      <input
        type="password"
        value={String(p.user_password || "")}
        onChange={(e) => onUpdateParam(step.id, "user_password", e.target.value)}
        placeholder="Password"
        className="mt-2 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
      />
    );
  }

  if (op === "unlock_pdf") {
    return (
      <input
        type="password"
        value={String(p.password || "")}
        onChange={(e) => onUpdateParam(step.id, "password", e.target.value)}
        placeholder="Current PDF Password"
        className="mt-2 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
      />
    );
  }

  return null;
}

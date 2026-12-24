"""Typed Pydantic v2 request/response schemas and custom preset payloads."""

from typing import Any, Literal

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    """Health probe payload."""

    status: str
    version: str


class CompressionResultMeta(BaseModel):
    """Compression telemetry returned via response headers and metadata endpoints."""

    original_bytes: int
    output_bytes: int
    saved_bytes: int
    saved_percent: float
    target_reached: bool | None = None
    applied_quality: int | None = None
    engine_used: str


class PdfCompressOptions(BaseModel):
    """Options for compressing PDF files with presets, target size, or custom values."""

    mode: Literal["basic", "strong", "target_size", "custom"] = "basic"
    target_bytes: int | None = Field(default=None, ge=1024)
    dpi: int = Field(default=144, ge=48, le=300)
    image_quality: int = Field(default=72, ge=10, le=100)
    grayscale: bool = False
    strip_metadata: bool = False
    flatten: bool = False


class PdfWatermarkOptions(BaseModel):
    """Custom text watermark configuration for PDF pages."""

    text: str = Field(min_length=1, max_length=120)
    opacity: float = Field(default=0.25, ge=0.05, le=1.0)
    angle: int = Field(default=45, ge=-180, le=180)
    font_size: int = Field(default=42, ge=8, le=160)
    color_hex: str = Field(default="#2563EB", pattern=r"^#[0-9a-fA-F]{6}$")
    position: Literal["center", "tiled", "top-right", "bottom-right", "custom"] = "center"
    custom_x: float = Field(default=0.5, ge=0.0, le=1.0)
    custom_y: float = Field(default=0.5, ge=0.0, le=1.0)
    pages: str = "all"


class PdfProtectOptions(BaseModel):
    """AES-256 PDF password encryption and permission flags."""

    user_password: str = Field(min_length=1, max_length=128)
    owner_password: str | None = Field(default=None, max_length=128)
    allow_print: bool = True
    allow_copy: bool = False
    allow_modify: bool = False


class PdfRedactionBox(BaseModel):
    """Normalized [0..1] bounding rectangle for permanent PDF text/region redaction."""

    page: int = Field(ge=1)
    x: float = Field(ge=0.0, le=1.0)
    y: float = Field(ge=0.0, le=1.0)
    width: float = Field(gt=0.0, le=1.0)
    height: float = Field(gt=0.0, le=1.0)


class ImageProcessOptions(BaseModel):
    """Options for converting, resizing, upscaling, and compressing images."""

    output_format: Literal["jpg", "png", "webp", "avif", "gif", "bmp", "tiff", "ico"] = "webp"
    mode: Literal["balanced", "strong", "target_size", "custom"] = "balanced"
    quality: int = Field(default=82, ge=1, le=100)
    target_bytes: int | None = Field(default=None, ge=1024)
    width: int | None = Field(default=None, ge=16, le=12000)
    height: int | None = Field(default=None, ge=16, le=12000)
    keep_aspect_ratio: bool = True
    rotate_deg: int = Field(default=0, ge=0, le=359)
    strip_exif: bool = True
    dpi: int | None = Field(default=None, ge=72, le=600)
    upscale_factor: float = Field(default=1.0, ge=1.0, le=4.0)
    upscale_mode: Literal["lanczos_sharp", "detail_denoise", "pixel_art"] = "lanczos_sharp"
    sharpen_amount: float = Field(default=0.65, ge=0.0, le=2.0)


class ImageBgRemoveOptions(BaseModel):
    """Options for AI neural / GrabCut image background removal and replacement."""

    model: Literal[
        "auto", "u2netp", "u2net", "isnet-general-use", "isnet-anime", "silueta", "grabcut_fast"
    ] = "auto"
    alpha_matting: bool = False
    feather_px: int = Field(default=1, ge=0, le=10)
    bg_mode: Literal["transparent", "solid", "blur"] = "transparent"
    bg_color_hex: str = Field(default="#FFFFFF", pattern=r"^#[0-9a-fA-F]{6}$")
    bg_blur_radius: int = Field(default=18, ge=4, le=60)
    output_format: Literal["png", "webp", "jpg"] = "png"


class ImageBgRefineOptions(BaseModel):
    """Options for interactive Magic Restore / Remove and GrabCut mask refinement."""

    mode: Literal["apply_mask", "grabcut_snap"] = "apply_mask"
    feather_px: int = Field(default=1, ge=0, le=10)
    bg_mode: Literal["transparent", "solid", "blur"] = "transparent"
    bg_color_hex: str = Field(default="#FFFFFF", pattern=r"^#[0-9a-fA-F]{6}$")
    bg_blur_radius: int = Field(default=18, ge=4, le=60)
    output_format: Literal["png", "webp", "jpg"] = "png"


class MediaProcessOptions(BaseModel):
    """Options for FFmpeg video & audio compression, upscaling, transcoding, and trimming."""

    output_format: Literal[
        "mp4", "webm", "mov", "avi", "mkv", "gif", "mp3", "wav", "m4a", "ogg", "flac", "opus"
    ] = "mp4"
    mode: Literal["balanced", "small", "whatsapp", "target_size", "custom"] = "balanced"
    target_bytes: int | None = Field(default=None, ge=10240)
    crf: int = Field(default=24, ge=15, le=45)
    video_bitrate_kbps: int | None = Field(default=None, ge=64, le=50000)
    audio_bitrate_kbps: int = Field(default=128, ge=32, le=512)
    resolution: Literal[
        "original", "2160p", "1440p", "1080p", "720p", "480p", "360p", "custom"
    ] = "original"
    custom_width: int | None = Field(default=None, ge=64, le=7680)
    custom_height: int | None = Field(default=None, ge=64, le=4320)
    fps: int | None = Field(default=None, ge=1, le=120)
    mute_audio: bool = False
    trim_start_sec: float | None = Field(default=None, ge=0.0)
    trim_end_sec: float | None = Field(default=None, gt=0.0)
    upscale_factor: float = Field(default=1.0, ge=1.0, le=4.0)
    upscale_sharpen: bool = True
    audio_sample_rate: Literal[0, 44100, 48000, 96000] = 0
    audio_enhance: bool = False


class DocumentConvertOptions(BaseModel):
    """Options for two-way document, eBook, and structured data conversions."""

    target_format: Literal[
        "pdf", "docx", "xlsx", "pptx", "epub", "txt", "md", "html", "csv", "json"
    ]
    page_size: Literal["A4", "Letter", "Legal"] = "A4"
    orientation: Literal["portrait", "landscape"] = "portrait"
    margin_mm: int = Field(default=15, ge=0, le=50)
    page_range: str = "all"
    dpi: int = Field(default=150, ge=72, le=600)
    upscale_factor: float = Field(default=1.0, ge=1.0, le=3.0)


class PdfUpscaleOptions(BaseModel):
    """High-resolution raster super-scaling and scan clarity enhancement for PDFs."""

    scale_factor: float = Field(default=2.0, ge=1.25, le=4.0)
    upscale_mode: Literal["lanczos_sharp", "detail_denoise", "pixel_art"] = "lanczos_sharp"
    target_dpi: int = Field(default=300, ge=150, le=600)
    enhance_contrast: bool = True
    sharpen_amount: float = Field(default=0.75, ge=0.0, le=2.0)


class PdfPageNumberOptions(BaseModel):
    """Custom page numbering configuration for PDF documents."""

    position: Literal["bottom-center", "bottom-right", "bottom-left", "top-right"] = "bottom-center"
    template: str = Field(default="{page} / {total}", max_length=60)
    start_num: int = Field(default=1, ge=1)
    font_size: int = Field(default=11, ge=7, le=36)
    color_hex: str = Field(default="#475569", pattern=r"^#[0-9a-fA-F]{6}$")
    margin_pt: float = Field(default=24.0, ge=8.0, le=96.0)


class PdfLayoutOptions(BaseModel):
    """PDF margin cropping and N-up booklet imposition options."""

    crop_left_pt: float = Field(default=0.0, ge=0.0, le=200.0)
    crop_right_pt: float = Field(default=0.0, ge=0.0, le=200.0)
    crop_top_pt: float = Field(default=0.0, ge=0.0, le=200.0)
    crop_bottom_pt: float = Field(default=0.0, ge=0.0, le=200.0)
    nup: Literal[1, 2, 4] = 1
    page_size: Literal["A4", "Letter"] = "A4"


class PdfRepositionOptions(BaseModel):
    """Reposition, align, scale, rotate, and re-fit existing PDF content on paper sheets."""

    offset_x_pt: float = Field(default=0.0, ge=-600.0, le=600.0)
    offset_y_pt: float = Field(default=0.0, ge=-600.0, le=600.0)
    scale_percent: int = Field(default=100, ge=25, le=200)
    rotate_deg: Literal[0, 90, 180, 270] = 0
    target_page_size: Literal["original", "A4", "Letter", "Legal"] = "original"
    orientation: Literal["auto", "portrait", "landscape"] = "auto"
    align: Literal["custom", "center", "top-left", "top-right", "bottom-left", "bottom-right"] = (
        "custom"
    )
    mirror_even_pages: bool = False
    page_range: str = "all"


class OcrOptions(BaseModel):
    """Options for OCR text extraction or Searchable PDF generation."""

    language: Literal["eng", "ind", "eng+ind"] = "eng"
    output_format: Literal["txt", "md", "docx", "searchable_pdf"] = "txt"
    dpi: int = Field(default=200, ge=100, le=300)


class PipelineStep(BaseModel):
    """Single executable step inside a chained FormaKnot workflow pipeline."""

    operation: Literal[
        "images_to_pdf",
        "merge_pdf",
        "split_pdf",
        "organize_pdf",
        "reposition_pdf",
        "compress_pdf",
        "upscale_pdf",
        "watermark_pdf",
        "page_numbers_pdf",
        "pdf_layout",
        "strip_metadata",
        "protect_pdf",
        "unlock_pdf",
        "convert_image",
        "remove_background",
        "generate_favicon",
        "to_pdf",
        "convert_document",
        "pdf_to_images",
        "ocr_extract",
        "process_media",
        "optimize_archive",
        "pack_archive",
    ]
    params: dict[str, Any] = Field(default_factory=dict)


class PipelineStepReport(BaseModel):
    """Execution telemetry for a single completed pipeline step."""

    step_index: int
    operation: str
    input_bytes: int
    output_bytes: int
    duration_ms: float
    notes: str = ""


# --- Print Studio: render a browser-computed imposition plan ---------------------------------
# The browser plans (layout logic lives in one place); the worker only draws. Every number is
# bounded and finite, and sizes are capped, because this is a trust boundary.

_Coord = Field(ge=-100_000.0, le=100_000.0, allow_inf_nan=False)
_Size = Field(ge=0.0, le=100_000.0, allow_inf_nan=False)


class PlanRect(BaseModel):
    """Rectangle in PDF points, origin bottom-left (y-up)."""

    model_config = {"extra": "forbid"}
    x: float = _Coord
    y: float = _Coord
    w: float = _Size
    h: float = _Size


class PlanPlacement(BaseModel):
    """Draw `clip` (displayed source page, crop-relative, y-up) into `dest`, turned clockwise."""

    model_config = {"extra": "forbid"}
    src: int = Field(ge=-1, le=100_000)
    clip: PlanRect
    dest: PlanRect
    rotate: Literal[0, 90, 180, 270] = 0


class PlanMark(BaseModel):
    """Printer mark: line, registration target, colour patch, or slug text."""

    model_config = {"extra": "forbid"}
    kind: Literal["line", "target", "patch", "text"]
    x: float = Field(default=0.0, ge=-100_000.0, le=100_000.0, allow_inf_nan=False)
    y: float = Field(default=0.0, ge=-100_000.0, le=100_000.0, allow_inf_nan=False)
    x2: float = Field(default=0.0, ge=-100_000.0, le=100_000.0, allow_inf_nan=False)
    y2: float = Field(default=0.0, ge=-100_000.0, le=100_000.0, allow_inf_nan=False)
    w: float = Field(default=0.0, ge=0.0, le=100_000.0, allow_inf_nan=False)
    h: float = Field(default=0.0, ge=0.0, le=100_000.0, allow_inf_nan=False)
    r: float = Field(default=0.0, ge=0.0, le=1_000.0, allow_inf_nan=False)
    width: float = Field(default=0.25, ge=0.0, le=20.0, allow_inf_nan=False)
    dash: list[float] = Field(default_factory=list, max_length=8)
    cmyk: list[float] = Field(default_factory=lambda: [1.0, 1.0, 1.0, 1.0], min_length=4, max_length=4)
    size: float = Field(default=6.0, ge=1.0, le=200.0, allow_inf_nan=False)
    text: str = Field(default="", max_length=200)


class PlanSheet(BaseModel):
    model_config = {"extra": "forbid"}
    w: float = Field(gt=0.0, le=14_400.0, allow_inf_nan=False)
    h: float = Field(gt=0.0, le=14_400.0, allow_inf_nan=False)
    placements: list[PlanPlacement] = Field(default_factory=list, max_length=1_000)
    marks: list[PlanMark] = Field(default_factory=list, max_length=5_000)
    trim_box: PlanRect | None = None
    bleed_box: PlanRect | None = None


class PrintPlan(BaseModel):
    model_config = {"extra": "forbid"}
    sheets: list[PlanSheet] = Field(min_length=1, max_length=2_000)


class RedactSearchOptions(BaseModel):
    """Find-and-redact: literal terms plus named regex presets. Text is removed, not covered."""

    model_config = {"extra": "forbid"}
    terms: list[str] = Field(default_factory=list, max_length=200)
    presets: list[Literal["emails", "phones", "idnums", "cards"]] = Field(default_factory=list, max_length=4)
    fill: Literal["black", "white"] = "black"


class PreflightOptions(BaseModel):
    model_config = {"extra": "forbid"}
    want_bleed_mm: float = Field(default=3.0, ge=0.0, le=20.0, allow_inf_nan=False)
    min_ppi: float = Field(default=240.0, ge=36.0, le=2400.0, allow_inf_nan=False)
    min_line_pt: float = Field(default=0.25, ge=0.01, le=5.0, allow_inf_nan=False)


class HairlineOptions(BaseModel):
    model_config = {"extra": "forbid"}
    min_pt: float = Field(default=0.25, ge=0.05, le=5.0, allow_inf_nan=False)

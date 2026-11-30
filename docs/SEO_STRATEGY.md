# FormaKnot SEO & GEO Strategy

Governed by the `seo-plan`, `seo`, and `seo-content` skills.

## 1. Site Architecture & URL Hierarchy

```text
/                                   # Homepage: Smart Auto-Detect Dropzone + 40 Tools in 7 Categories
├── /tools/[slug]                   # 39 Dedicated Tool Pages (+ /studio route)
│   ├── /tools/compress-pdf
│   ├── /tools/target-size-pdf
│   ├── /tools/universal-upscaler
│   ├── /tools/remove-background
│   ├── /tools/upscale-pdf
│   ├── /tools/reposition-pdf
│   ├── /tools/archive-optimizer
│   ├── /tools/favicon-generator
│   ├── /tools/ebook-converter
│   ├── /tools/page-numbers-pdf
│   ├── /tools/pdf-layout
│   ├── /tools/compare-pdf
│   ├── /tools/pdf-form-filler
│   ├── /tools/merge-pdf
│   ├── /tools/split-pdf
│   ├── /tools/pdf-to-word
│   ├── /tools/word-to-pdf
│   ├── /tools/compress-image
│   ├── /tools/image-converter
│   ├── /tools/compress-video
│   ├── /tools/video-converter
│   ├── /tools/audio-converter
│   ├── /tools/ocr-extract
│   ├── /tools/metadata-stripper
│   └── ... (all 40 registry tools)
├── /studio                         # Interactive PDF Studio (Drag Reorder, Rotate, eSign, Watermark, Redact)
├── /pipeline                       # Multi-Step Workflow Pipeline Builder (23 Ops + 5 Recipes)
├── /compare/formaknot-vs-smallpdf  # Factual Comparison & GEO Hub
├── /privacy                        # E-E-A-T Trust & Zero-Upload Architecture Disclosure
├── /history                        # Local IndexedDB History (noindex)
├── /robots.txt                     # Generated via src/app/robots.ts
└── /sitemap.xml                    # Generated via src/app/sitemap.ts
```

## 2. Metadata & Technical SEO Rules

- **Title Formula (`50–60 chars`)**: `{Tool Name} Free & Private - {Key Differentiator} | FormaKnot`
- **Meta Description (`120–160 chars`)**: `{Action} {formats} {privacy/target-size value prop} with zero daily paywalls.`
- **Canonical & Indexability**:
  - Every public Server Component route exports `generateMetadata` with `alternates.canonical`.
  - `/history` is marked `robots: { index: false, follow: true }` because it holds local session output only.
- **Heading Hierarchy**: Strictly one `<h1>` per page, semantic `<h2>` for sections (`How It Works`, `Parameters & Custom Mode`, `FAQ`, `Related Tools`), and `<h3>` for items.
- **Core Web Vitals Targets**:
  - `LCP < 2.5s`: Minimal Hero DOM, `next/font` swap, zero blocking third-party scripts.
  - `INP < 200ms`: Heavy client engines (`pdf-lib`, `pdfjs-dist`, `tesseract.js`, `jszip`) dynamically imported on interaction.
  - `CLS < 0.1`: Explicit container heights on dropzone, preview thumbnails, and skeleton loaders (`loading.tsx`).

## 3. Structured Data (JSON-LD)

| Route Type | Schema Types |
| :--- | :--- |
| `/` (Homepage) | `WebSite`, `Organization`, `SoftwareApplication` |
| `/tools/[slug]` | `SoftwareApplication`, `BreadcrumbList`, `FAQPage` (paired strictly with visible FAQ content) |
| `/studio`, `/pipeline` | `WebApplication`, `BreadcrumbList` |
| `/compare/formaknot-vs-smallpdf` | `Article`, `FAQPage`, `BreadcrumbList` |

## 4. E-E-A-T & Generative Engine Optimization (GEO)

- **Original Educational Content**: Every `/tools/[slug]` page includes step-by-step instructions, supported input/output specifications, a parameter guide for Custom mode, privacy execution transparency (`Local Browser` vs `Auto-Deleted Worker`), and 3–4 authentic FAQs.
- **Internal Linking Cluster**: Each tool page cross-links to 3–4 closely related tools (e.g., `Compress PDF` ↔ `Merge PDF` ↔ `PDF to Word` ↔ `Metadata Stripper`) and `/pipeline`.
- **AI Citation Readiness**: Concise answer-first summaries, structured feature comparison tables (`/compare/formaknot-vs-smallpdf`), and verifiable technical specifications (`/privacy`).

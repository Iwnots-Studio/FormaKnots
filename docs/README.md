# FormaKnot by IWNOTS — Documentation Hub

Welcome to the central technical documentation for **FormaKnot** by **IWNOTS** *(Innovative Web and Network Oriented Technology Studio)*. Every architectural decision, setup procedure, deployment blueprint, and implementation log is organized below.

## Documentation Index

| Document | Purpose |
| :--- | :--- |
| [INSTALL.md](./INSTALL.md) | **End-User & Release Installation Guide** — Windows Installer (`.exe`), Portable ZIP, Android `.apk`/`.aab`, iOS/iPadOS Xcode, macOS/Linux builds, SHA-256 verification & LAN worker pairing. |
| [PREVIEW.md](./PREVIEW.md) | **Visual All-Pages Preview Gallery** showcasing all `32` live screenshots across `/`, `/studio`, `/pipeline`, `/history`, `/privacy`, `/compare/formaknot-vs-smallpdf`, and every `/tools/[slug]` category. |
| [SETUP.md](./SETUP.md) | Prerequisites, local Python `.venv` + Next.js dev setup, Docker Compose full-stack setup, and troubleshooting. |
| [DEPLOYMENT.md](./DEPLOYMENT.md) | Production deployment blueprints for **Vercel**, **Cloudflare Workers** (`@opennextjs/cloudflare`), and **Docker Backend Workers** (Cloud Run / Fly.io / Railway / VPS). |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Hybrid Client/Server routing, Dual-Mode capability auto-detection, Interactive PDF Studio, Pipeline engine, and Ephemeral Cleanup security model. |
| [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) | Color tokens, typography (`Inter` + `JetBrains Mono`), WCAG 2.2 contrast guidelines, and `ui-ux-pro-max` rules. |
| [API_REFERENCE.md](./API_REFERENCE.md) | Complete FastAPI `/api/v1` endpoint catalog, JSON payload schemas, response headers, and `curl` examples. |
| [SEO_STRATEGY.md](./SEO_STRATEGY.md) | URL hierarchy, `generateMetadata`, `robots.txt`, `sitemap.xml`, JSON-LD structured data, and GEO/E-E-A-T strategy. |
| [VALIDATION_REPORT.md](./VALIDATION_REPORT.md) | Multi-breakpoint (`375px`–`1440px`) Light/Dark visual verification audit and Playwright E2E evidence. |
| [vault/README.md](./vault/README.md) | **Brankas (Password, API Key, TOTP)** — panduan pengguna, keamanan, panduan pengembang, build & rilis, FAQ. Desain: [ARCHITECTURE_VAULT_REMINDERS.md](./ARCHITECTURE_VAULT_REMINDERS.md). |
| [reminders/README.md](./reminders/README.md) | **Pengingat** — panduan pengguna, panduan pengembang, dan laporan QA browser (Brankas + Pengingat). |
| [sync/README.md](./sync/README.md) | **Sinkronisasi antar perangkat (v0.3.0)** — [panduan pengguna](./sync/PANDUAN_PENGGUNA.md), [keamanan](./sync/KEAMANAN.md), [panduan pengembang](./sync/PANDUAN_PENGEMBANG.md), [FAQ](./sync/FAQ_TROUBLESHOOTING.md), [checklist uji perangkat nyata](./sync/CHECKLIST_UJI_PERANGKAT.md), dan [arsitektur + model ancaman](./sync/ARCHITECTURE_SYNC.md) (WebRTC + QR, tanpa server). |
| [updates/README.md](./updates/README.md) | **Pembaruan dengan konfirmasi & kompatibilitas update (v0.3.1)** — [panduan pengguna](./updates/PANDUAN_PENGGUNA.md), [panduan pengembang](./updates/PANDUAN_PENGEMBANG.md) (termasuk membuat kunci penandatanganan), [panduan pengujian](./updates/PANDUAN_PENGUJIAN.md), [ADR-007](./updates/ARCHITECTURE_UPDATER.md) (dialog konfirmasi saat dibuka, unduh dan pasang) dan [ADR-006](./updates/ARCHITECTURE_UPDATES.md) (sumber GitHub Releases, CSP, kompatibilitas data). |
| [WORKLOG.md](./WORKLOG.md) | Transparent chronological log of all research, skills applied, files created/modified, test outputs, and fixes. |
| [CHANGELOG.md](./CHANGELOG.md) | Versioned milestone release summary. |

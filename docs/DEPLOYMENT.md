# Deployment Guide — Vercel, Cloudflare Workers & Backend Worker

Because FormaKnot (by IWNOTS) uses a **Hybrid Smart Architecture**, deployment separates cleanly into two layers:
1. **Frontend Web App (`frontend/`)**: Deployable to **Vercel** OR **Cloudflare Workers**.
2. **Heavy Processing Worker (`backend/`)**: Deployable to any container host (Google Cloud Run, Fly.io, Railway, Render, or VPS via Docker).

> [!IMPORTANT]
> **Standalone Mode vs Full Hybrid Mode**:
> Even if you deploy **only** the Next.js frontend to Vercel or Cloudflare Workers without running a Python backend, all **Browser-Local** and **Hybrid-Browser** features (`Merge PDF`, `Split PDF`, `PDF Studio` reorder/rotate/text/eSign, `Compress/Convert Image`, `Images to PDF`, `CSV/JSON/MD`, `Client OCR`, plus on-demand browser `@ffmpeg/ffmpeg` WASM media processing) and PWA offline shell support (`manifest.webmanifest` + `sw.js`) work out of the box! Connecting a backend container unlocks Archive/Favicon packs, two-way EPUB/Office roundtrips, AcroForm inspect/fill, visual PDF Diff Compare, SSE real-time worker FFmpeg streaming, and deep PDF resampling.

---

## Option 1: Deploy Frontend to Vercel

Ready-to-use config file: [`frontend/vercel.json`](../frontend/vercel.json).

### Via Vercel CLI
```bash
npm install -g vercel
cd frontend
vercel login
vercel --prod
```

### Via Vercel Git Dashboard
1. Import this repository in **Vercel -> Add New Project**.
2. Set **Root Directory** to `frontend`.
3. Keep Framework Preset as **Next.js**.
4. Configure **Environment Variables**:
   - `NEXT_PUBLIC_SITE_URL`: `https://your-app.vercel.app`
   - `NEXT_PUBLIC_API_URL`: `https://api.your-domain.com` *(point to your backend container URL, or leave unset if running browser-only tools)*
5. Click **Deploy**. `vercel.json` automatically applies security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`).

---

## Option 2: Deploy Frontend to Cloudflare Workers

Ready-to-use configs: [`frontend/wrangler.jsonc`](../frontend/wrangler.jsonc) and [`frontend/open-next.config.ts`](../frontend/open-next.config.ts).

FormaKnot uses **`@opennextjs/cloudflare`** (`^1.3.0`) and **Wrangler v4** (`^4.148.0`) to run full Next.js 16 App Router SSR (`generateMetadata`, dynamic `/tools/[slug]`, `sitemap.ts`, `robots.ts`) natively on Cloudflare Workers.

### Step-by-Step Cloudflare Workers Deployment
1. **Authenticate Wrangler**:
   ```bash
   cd frontend
   npx wrangler login
   ```
2. **Update Worker Variables** in `frontend/wrangler.jsonc`:
   ```jsonc
   "vars": {
     "NEXT_PUBLIC_API_URL": "https://api.your-domain.com",
     "NEXT_PUBLIC_SITE_URL": "https://formaknot.your-subdomain.workers.dev"
   }
   ```
3. **Build & Preview Locally on Workerd**:
   ```bash
   npm run cf:build
   npx wrangler dev
   ```
4. **Deploy to Cloudflare Global Network**:
   ```bash
   npm run cf:deploy
   ```
5. **Cloudflare Limits & Tips**:
   - Standard Workers bundle size limits apply cleanly because heavy client tools (`pdf-lib`, `pdfjs-dist`, `tesseract.js`) execute in the user's browser, while `public/pdf.worker.min.mjs`, `public/vendor/ffmpeg/*`, and PWA assets (`manifest.webmanifest`, `sw.js`, PNG icons) are served directly as static files from the `ASSETS` binding without enlarging the Worker JS bundle.
   - Browser FFmpeg WASM (`mediaClient.ts`) loads `@ffmpeg/ffmpeg` UMD scripts from `/vendor/ffmpeg/` without bundling dynamic `new Worker(new URL(...))` expressions in Turbopack/OpenNext and uses the single-thread core so COOP/COEP headers are not required.
   - Large file uploads for Video/PDF/Office go **directly from the browser to `NEXT_PUBLIC_API_URL`** (never proxied through the Cloudflare Worker), avoiding Worker request-body/CPU timeouts!

---

## Option 3: Deploy Python FastAPI Worker (`backend/Dockerfile`)

Deploy `backend/` as a Docker container anywhere that supports standard OCI images (`>= 2 GB RAM` recommended for `LibreOffice` + `RapidOCR` + `FFmpeg`).

### Example A: Fly.io
```bash
cd backend
fly launch --name formaknot-worker --no-deploy
fly scale memory 2048
fly secrets set FORMAKNOT_CORS_ORIGINS='["https://your-app.vercel.app","https://formaknot.your-subdomain.workers.dev"]'
fly deploy
```

### Example B: Google Cloud Run
```bash
cd backend
gcloud builds submit --tag gcr.io/PROJECT_ID/formaknot-worker
gcloud run deploy formaknot-worker \
  --image gcr.io/PROJECT_ID/formaknot-worker \
  --memory 2Gi \
  --cpu 2 \
  --port 8000 \
  --allow-unauthenticated \
  --set-env-vars 'FORMAKNOT_CORS_ORIGINS=["https://your-app.vercel.app"]'
```

### Example C: Self-Hosted VPS with Reverse Proxy (Nginx / Caddy)
```bash
git clone <your-repo>
cd converter-compressor
cp .env.example .env
# Edit FORMAKNOT_CORS_ORIGINS and NEXT_PUBLIC_API_URL in .env
docker compose up -d --build
```

> [!WARNING]
> Always set `FORMAKNOT_CORS_ORIGINS` strictly to your exact Vercel/Cloudflare/custom frontend origin(s), and ensure your reverse proxy (`nginx client_max_body_size 500M;`) allows large video/PDF uploads when using media tools.

---

## Option 4: Native Desktop (`.exe` / `.dmg` / `.AppImage`) & Mobile/Tablet (`.apk` / `.aab`)

FormaKnot (by IWNOTS) also packages into installable executables using the static export target (`npm run build:native` in `frontend/`):
- **Desktop (`apps/desktop/`)**: Tauri v2 + PyInstaller FastAPI/FFmpeg sidecar (`FormaKnot-v0.2.9-windows-x64-setup.exe` & `FormaKnot-v0.2.9-windows-x64-portable.zip`).
- **Mobile & Tablet (`apps/mobile/`)**: Capacitor 7 Android (`FormaKnot-v0.2.9-android-release.apk` / `.aab`) & iOS/iPadOS (`apps/mobile/ios/App`).
- **Automated Multi-OS Releases**: Push a `v*` tag to trigger [`.github/workflows/release.yml`](../.github/workflows/release.yml) for Windows, macOS, Linux, and Android artifacts.
- See **[docs/INSTALL.md](./INSTALL.md)** for full end-user installation instructions, SHA-256 verification, and LAN worker pairing.

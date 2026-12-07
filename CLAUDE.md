# FormaKnot — Project Instructions

## Tech Stack
- Frontend: Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 · `lucide-react` · `idb` · pdf-lib / pdfjs-dist / ffmpeg.wasm / tesseract.js
- Backend worker: Python ≥3.11 FastAPI (`backend/src/omniforge/`), shipped as PyInstaller sidecar `formaknot-worker`
- Desktop: Tauri v2 (`apps/desktop/src-tauri/`) · Mobile: Capacitor 7 Android/iOS (`apps/mobile/`)
- One UI codebase, two builds: web (`output: "standalone"`) and native static export (`FORMAKNOT_BUILD_TARGET=native` → `frontend/out/`)

## Build & Run
- Frontend dev: `cd frontend && npm run dev` · build: `npm run build` · native export: `npm run build:native`
- Backend dev: `cd backend && .\.venv\Scripts\uvicorn.exe omniforge.main:app --port 8000 --reload`
- Desktop: `cd apps/desktop && npm run dev` · release: `scripts\build-release.ps1 -Version "x.y.z"`
- Mobile: `cd apps/mobile && npm run sync` · release: `scripts\build-release.ps1 -Version "x.y.z"`

## Testing
- Frontend: `npm test` (Vitest, `src/__tests__/`), `npm run lint`, `npx playwright test` (`frontend/e2e/`)
- Backend: `pytest -v`, `ruff check src tests`, `mypy src`

## Project Structure
- `frontend/src/app/` routes · `components/<domain>/` UI · `lib/<domain>/` logic
- `lib/tools/registry.ts` — catalog of 40 file tools (categories, execution mode, i18n titles)
- `lib/client-engines/` — in-browser engines · `lib/api/client.ts` — worker HTTP client
- `lib/platform/runtime.ts` — ALL platform differences (web/tauri/capacitor), worker URL + `X-FormaKnot-Token`, `saveExportedBlob()`
- `lib/storage/` — IndexedDB history (`historyDb.ts`), localStorage presets
- `backend/src/omniforge/services/` — processing services; `storage.py` `job_workspace()` ephemeral temp dirs

## Code Style
- Icons: `lucide-react` only, no emoji in UI. Touch targets `min-h-[44px]`. Cards `rounded-xl border border-slate-200 dark:border-slate-800`.
- Colors: slate canvas, `blue-600` primary, `orange-600` CTA; category accents in `CATEGORY_META`. Numbers/keys in `font-mono`.
- Every user-facing string is bilingual (`id` default, `en`): `dictionaries.ts` or `locale === "id" ? … : …`.
- Errors shown with `role="alert"`; async buttons disabled while processing; respect `prefers-reduced-motion`.
- Platform-specific code goes through `lib/platform/`, never inline `window.__TAURI_INTERNALS__` checks in components.
- `components/workspace/ToolWorkspace.tsx` is 4k+ lines — do not add to it; build new, small components.

## Security Rules
- Vault/credential data never goes to the FastAPI worker or any server/CDN; crypto lives in `lib/vault/` (see `docs/ARCHITECTURE_VAULT_REMINDERS.md`). Only vault *ciphertext* may move, and only through the paired device-to-device sync channel (`docs/sync/ARCHITECTURE_SYNC.md`, ADR-005): never plaintext, never keys, never `iceServers`.
- Sensitive exports must not call `addHistoryEntry`.
- No runtime CDN loads; vendor assets go in `frontend/public/vendor/`.

## Conventions
- Conventional Commits with scope: `feat(mobile): …`, `fix(desktop): …`, `fix(ux): …`
- Update `docs/CHANGELOG.md` and `docs/WORKLOG.md` with each release-relevant change.

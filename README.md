# EXPILO — AI Medicine Expiry & Follow-Through Agent

EXPILO helps households prevent forgotten emergency and rarely used medicines from sitting past their expiry dates inside home cabinets. Instead of requiring users to log every tablet or merely firing one-off notifications, EXPILO combines **local OCR package scanning**, **deterministic expiry intelligence**, and a **stateful 6-step follow-through agent** (`Observe -> Analyze -> Decide -> Act -> Follow Through -> Explain`).

## Key Capabilities

- **Bulk Medicine Package Scanner (`/scanner`)**:
  - Multi-image upload, live camera capture (where supported), and a built-in **Scan 4 Sample Packages (Real OCR)** mode that renders synthetic medicine cartons to canvas and processes them through real on-device Tesseract.js OCR.
  - Local canvas preprocessing (contrast stretching & optional binarization) and a shared on-device Tesseract worker reused across queued scans.
  - Tesseract WASM core, worker, and `eng.traineddata.gz` are served same-origin from `public/tesseract/` at `/tesseract`, so once the app is loaded, OCR makes no third-party network requests. EXPILO is not a service-worker PWA; loading or reloading the app itself requires network access.
  - Recognizes `MM/YYYY`, `MM/YY`, `DD/MM/YYYY`, `YYYY-MM`, and month-name stamps; detects manufacturing-only dates (`MFG`/`MFD`), multiple dates, and ambiguous formats (`DD/MM/YYYY` vs `MM/DD/YYYY`); refuses to guess unreadable dates and never pre-fills a proposed date for ambiguous stamps.
  - Editable OCR review queue with duplicate & similar-medicine warnings before saving. Only compressed thumbnails are persisted in IndexedDB, not full-resolution originals.
- **Persistent Medicine Inventory (`/inventory`, `/inventory/[id]`)**:
  - Stored locally in IndexedDB (`expilo-local-db`) with `localStorage` fallback and strict isolation between **Demo Mode** and **My Cabinet** (private user workspace).
  - Search, status filtering, expiry sorting, batch tracking, manual entry, editing, archiving/removal, and detailed status explanations.
- **Proactive 6-Step Follow-Through Agent (`/activity`)**:
  - **Observe** inventory, verification status, and task history.
  - **Analyze** expired items, near-expiry windows, unverified dates, stale stock confirmations, overdue tasks, and woken snoozes.
  - **Decide** using deterministic safety rules (never auto-disposes; confirms physical presence before creating disposal tasks).
  - **Act** via application tools (status sync, task creation, non-spammy deduplicated reminders, snooze wake-up, bounded escalation).
  - **Follow Through** across snoozes and reloads. Background checks run while the app is open (every 60 seconds) and immediately on load; there are no push notifications.
  - **Explain** every decision clearly in plain language.
- **Follow-Up Task Center (`/tasks`)**:
  - Dedicated resolution workflows: Confirm Still Present, Confirm Expiry Date, Mark Removed/Consumed, Mark Disposal Completed (with pharmacy/approved disposal confirmation), Snooze, Reschedule, and Dismiss.
  - Dismissing a task suppresses that rule until the medicine record is updated; the background timer only wakes the agent when a snooze, escalation, status change, or cooldown re-alert is actually due.
  - State persistence is serialized and tolerant of partial/older stored snapshots.

## Safety & Privacy Boundaries

- Never displays `"Safe to Consume"` solely based on printed expiry dates (verified items show **Date Verified**).
- Never guesses unreadable or manufacturing-only expiry dates (flags **Needs Review**).
- Never provides dosage, diagnosis, treatment, or disposal prescriptions; directs users to pharmacists and approved local take-back guidance.
- Processes all images and inventory data locally on-device with no paid APIs or cloud LLM keys required.

## Local Development Commands

```bash
npm install
npm run dev
```

Verification commands:

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

## Deploying to Vercel (Free / Hobby)

No environment variables, paid APIs, database, or server configuration are required. Vercel auto-detects Next.js; keep the default build command (`next build`), output directory (`.next`), and install command (`npm install`). The `public/tesseract/` assets are about 40 MB in total, under the Hobby plan's 100 MB CLI source-upload limit.

### Option A — Vercel CLI (no Git repository required)

```bash
npm install
npm test
npm run typecheck
npm run lint
npm run build
npx vercel login
npx vercel --prod
```

On the first `npx vercel --prod`, accept the defaults to create/link the project in your account. Vercel uploads the source, runs the build in the cloud, and prints the production URL. Camera capture works on the deployed site because Vercel serves HTTPS.

### Option B — GitHub + Vercel

1. Create a repository (the included `.gitignore` excludes `node_modules/`, `.next/`, and other build artifacts), commit, and push.
2. In the Vercel dashboard choose **Add New → Project**, import the repository, leave framework and build settings at their detected defaults, and click **Deploy**.

No `.vercelignore` is needed: Vercel CLI already excludes `.next` and `node_modules` by default.

## Known Limitations

- **Data lives only in this browser profile on this device.** There is no account, server sync, or cross-device transfer. Clearing site data, using another browser/device, or browser storage eviction (for example Safari's 7-day cap on script-writable storage without interaction) removes the cabinet. Export a JSON copy from Settings for safekeeping.
- **JSON export is download-only.** Importing/restoring a previously exported JSON file is not implemented in this version.
- **Degraded storage fallback.** If IndexedDB is unavailable, EXPILO falls back to `localStorage` (smaller capacity) and then to in-memory storage (lost on reload/tab close). The app shows a banner and Settings reports the active backend.
- **Not an offline PWA.** There is no service worker app-shell cache or push notification support. Opening or reloading the app requires the host, and follow-up checks run only while the app is open (plus on load). OCR itself is served same-origin: the first OCR run fetches roughly 15 MB (worker, WASM core, and `eng.traineddata.gz`) from `/tesseract`, with no third-party requests.
- **Camera requires a secure context.** Use the HTTPS Vercel URL (or `localhost`); plain-HTTP LAN addresses will not expose the camera.
- **OCR is assistive, not authoritative.** Accuracy depends on lighting, print quality, and package curvature; users must verify extracted dates before saving.
- **Dependency audit notes.** `npm audit` reports advisories in Next 15's nested PostCSS 8.4.31 (build-time CSS processing) and in dev-only tooling (Vitest/JSDOM). Remediation requires major framework/test upgrades, so it is not applied here.

## Real-User Testing Checklist

1. Open the deployed HTTPS URL, switch to **My Cabinet**, add a medicine, reload, and confirm it persists with the Demo Mode banner absent.
2. Switch between **Demo Mode** and **My Cabinet** and confirm each keeps its own separate records.
3. On `/scanner`, run **Scan 4 Sample Packages** and verify real OCR completes with no third-party network requests; verify a date before saving.
4. On `/inventory`, confirm the saved scan appears with its thumbnail and expiry details after reload.
5. On `/tasks`, complete or snooze a follow-up and confirm the reminder badge/list updates accordingly.
6. In `/settings`, save thresholds, export a JSON copy, and inspect the downloaded file contents.
7. Test live camera capture on a phone over the Vercel HTTPS URL (allow camera permission when prompted).

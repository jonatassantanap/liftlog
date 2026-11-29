# LiftLog

Personal, ad-free, offline-first strength & hypertrophy tracker (PWA).

**Stack:** Vite + React 19 + TypeScript, Tailwind CSS v4, Lucide icons, Dexie (IndexedDB), vite-plugin-pwa (Workbox), Zod.

```bash
npm install
npm run dev       # http://localhost:5173
npm test          # unit tests (vitest + fake-indexeddb)
npm run build     # production build + service worker in dist/
npm run preview   # serve dist/ (test install/offline here)
npm run icons     # regenerate PNG icons from public/favicon.svg
```

To install on a phone, serve `dist/` over **HTTPS** (any static host such as Netlify, Cloudflare Pages, or Vercel; SPA fallback to `index.html`), then use *Add to Home Screen*.

## Data model (`src/db/types.ts`)

| Table | Purpose | Key indexes |
|---|---|---|
| `exercises` | Seeded library (stable `ex_*` ids) + custom (`custom_*`) | `name`, `equipment`, `*primaryMuscles` |
| `programs` | Mesocycles: `weeks[] → days[] → exercises[] (slots) → sets[]` | `status`, `parentProgramId` |
| `workouts` | Logged sessions (Phase 2) | `startedAt`, `[programId+weekIndex]` |
| `setLogs` | One flat row per set, for analytics and PRs (Phase 2/4) | `[exerciseId+completedAt]` |
| `bodyweights` | Daily bodyweight (Phase 4) | `&date` |
| `photos` | Progress photos as Blobs (Phase 4) | `date` |
| `aiConversations` | AI architect chats (Phase 3) | `updatedAt` |
| `settings` | Single `app` row: units, bars, plates, warm-up templates, AI key | — |

Cross-week identity: `dayKey` and `slotKey` stay the same for "the same day or exercise slot" across weeks. This drives forward-propagated edits, "swap for remaining weeks", and progression lookups.

Backups (Settings → Export JSON) contain every table, with photos inlined as base64. The API key is excluded by default.

## Program import / export (no API key)

**Programs → Import → Copy instructions**, paste them into any AI chat, then upload or paste its reply. Programs export to the same Markdown format (**⋯ → Export as file**), or with **⋯ → Copy for an AI to edit** you can ask a chat to modify one. See [docs/PROGRAM_FORMAT.md](docs/PROGRAM_FORMAT.md).

## Spreadsheets and messy text

**Programs → Import → Upload spreadsheet** (.xlsx/.csv). Without an API key, LiftLog prepares a message (sheet + format) to paste into a free AI chat. With an optional Anthropic API key (Settings → AI assistant), Claude reads it directly using structured outputs (`src/lib/ai.ts`), with server-side refusal fallback enabled. Every import ends in the same review screen.

An in-app AI chat was prototyped and dropped: the copy-to-any-chat flow covers it with no key or cost.

## Progress, PRs and body tracking

- **PRs** are detected when a set is ticked (heaviest weight, rep PR at that weight or heavier, best e1RM) against history since the optional PR baseline date. A first session never counts as a PR.
- **Progress** tab: weekly recap (workouts, time, tonnage, PR sets, week streak), 12-week tonnage, per-exercise charts (e1RM / top set / volume), records, rep maxes, history, and a yearly **Wrapped**.
- **Body** tab: bodyweight with a 7-day moving average; progress photos (resized on device) with 2-4 photo comparison.
- Chart colours (`src/components/charts.tsx`) were checked with a palette validator against the dark chart surface.

## Workout history import

Bring years of logs from other apps: **Settings → Workout history → Import history**. Strong/Hevy/LiftLog CSVs are recognised automatically. For any other file, an AI (any chat, or Claude with a key) only writes a small column *mapping* from the headers and sample rows; LiftLog converts every row locally, so file size isn't limited and numbers aren't retyped by the AI. Reviewable, duplicate-safe, undoable. See [docs/HISTORY_FORMAT.md](docs/HISTORY_FORMAT.md).

## Backups

Data lives in the browser's storage on the phone and survives battery death, but not losing the phone. After each workout (and via a Home reminder when the last backup is over 7 days old), **Back up now** opens the share sheet. Choose *Save to Files → iCloud Drive* (or Google Drive / email). The post-workout backup skips photos to stay small; **Settings → Back up now** includes them. Restore with **Settings → Import JSON**.

## Decisions log

- Default unit: **kg**.
- Auto-progression: next-session targets are **shown as a suggestion** you accept, not silently pre-filled.
- Warm-ups: generated from **Wendler 5/3/1** (40% × 5, 50% × 5, 60% × 3 of training max), automatically for barbell-type compound lifts only. Training max = saved value on the exercise, else 90% of best e1RM (last 120 days), else derived from today's working set. Warm-ups round down to the plate step.
- Rest timer: no rest between superset members or before a drop set; warm-up rests are capped at 60 s.
- A week advances once every day that has exercises is completed.

## Hosting

`.github/workflows/deploy.yml` builds, tests, and deploys every push to `main` to GitHub Pages at `https://<user>.github.io/<repo>/`. One-time setup: repo **Settings → Pages → Source: GitHub Actions**.

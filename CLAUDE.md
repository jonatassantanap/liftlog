# HealthLog (formerly LiftLog): notes for future sessions

A personal, single-user, offline-first training, nutrition and body tracker (PWA). Shown to the user as **HealthLog**; the repo, URL, IndexedDB name (`liftlog`), backup format id and Drive folder ("LiftLog Backups") keep the old name on purpose (existing installs and backups must keep working). The owner is not a developer: explain things in plain language, give them links and tap-by-tap steps, and verify changes yourself before saying they work.

**Deploying:** the owner is the only user and tests on the phone themselves. Standing permission: when they ask for a change, verify it (tsc, tests, build, Playwright) and then push it to `main` to publish it, **without asking first**. Then tell them what changed and how to update the app.

**Live app:** https://jonatassantanap.github.io/liftlog/ · every push to `main` deploys via `.github/workflows/deploy.yml` (tests → build → GitHub Pages). Check a deploy with `gh run list -R jonatassantanap/liftlog --limit 1`.

## Commands

```bash
npm install
npm run dev        # local dev
npm test           # vitest (fake-indexeddb); keep it green
npx tsc -b         # strict type-check (noUnusedLocals is on)
npm run build      # build + service worker; BASE_PATH=/liftlog/ to mimic Pages
npm run preview    # serve dist/ on :4173
```

UI checks: Playwright + Chromium are preinstalled in the cloud container. Write a CommonJS script that does `require('playwright')` (run with `NODE_PATH=$(npm root -g)`), use `devices['iPhone 13']`, and drive `npm run preview`. To test the AI paths without a key, intercept `https://api.anthropic.com/**` with `page.route`. Look at screenshots: several real bugs were only visible that way.

Commits: author `jonatassantanap <jonatassantanap@users.noreply.github.com>` (never the personal email; a privacy hook blocks it).

## Owner's product decisions (don't silently change)

- **UI language: Brazilian Portuguese everywhere** (`<html lang="pt-BR">`, dates/numbers via `'pt-BR'`). Kept in English on purpose: exercise library names, `EQUIPMENT_LABEL` (used in AI prompts/program export; the UI uses `EQUIPMENT_PT`), AI prompt texts, `docs/*.md`, file-format ids. Numeric inputs accept a decimal comma (`NumberInput`/`DecimalInput` are text fields parsed with `lib/num.ts` `parseNum`).
- **Nutrition tab** (`/nutrition`, tabs `?aba=dia|alimentos|gasto`): food diary (P/C/G/Álcool, kcal auto = 4/4/9/7 with optional override), custom foods (favorites, search), a trash icon on every diary/exercise row (deletes at once, toast with "Desfazer"; `toast()` takes an optional action), exercise kcal entries (`burns`; finished workouts are offered as a one-tap entry, linked by `workoutId`). Daily expenditure = **manual BMR** (sovereign: never overwritten silently; ±1/5/10 buttons; Mifflin-St Jeor is only a suggestion applied after confirm) + activity (level factor or custom factor/kcal, toggle) + **dynamic TEF** (default 25/8/2/15 % of each macro's kcal, editable, toggle) + burns. Bodyweight stays in Corpo (now with optional % fat and note) and never changes the BMR; it only feeds the Mifflin suggestion.
  - **Daily goal** (owner asked: "the daily deficit decides my rate of weight loss"): `settings.nutrition.goal` {enabled, mode deficit|surplus, kcal}. Dia tab shows the pace (7700 kcal ≈ 1 kg), how much can still be eaten (`goalIntake` solves for TEF growing with intake), and the real pace = average balance of the 7 days *before* the selected day, counting only days with food logged. Home shows "ainda cabem X kcal".

- **Units:** kg default. Weights are stored in the unit chosen in Settings; switching units converts stored data.
- **Progression is a suggestion, not autofill.** Suggested weight/reps appear as grey placeholders; tapping ✓ on an empty set uses them; "Use" fills a whole exercise.
- **Warm-ups:** Wendler 5/3/1 (40/50/60% of training max × 5/5/3), added automatically **only to barbell-type compound lifts**. Training max = saved on the exercise, else 90% of best e1RM (120 days), else from today's working set. Warm-ups round down. Warm-ups always come first: with a template, it wins over "Aq" sets written in the program (a tap on a set number in the builder cycles its type, which once left a stray warm-up at the end and blocked 5/3/1); "+ Aquecimento" adds the whole default scheme when there's none, else one set before the work (`addWarmup`).
- **No in-app AI chat** (built, then dropped by the owner). AI is used through "copy instructions → any free AI chat → paste/upload the reply". An Anthropic API key is optional and only lets LiftLog do the same conversions itself.
- **Backups:** data only lives on the phone. After each finished workout, offer a backup. **Weekly rule (owner asked):** a backup is due when `lastBackupAt` is before this Sunday 00:00 (`lib/weeks.ts` `weeklyBackupDue`); while due, `components/BackupReminder.tsx` pops a sheet at the top on the first app open and again after every new log (sets, food, burns, weigh-ins, photos; not during a workout), and Home shows a banner.
  - **Daily rule (owner asked):** the first log of each day (`dailyBackupDue`: no backup since today 00:00) triggers a backup, in `BackupReminder.tsx`: with Drive connected and a valid token (and `driveAutoBackup`) it uploads silently with a toast; otherwise (no Drive, token expired, upload failed) the "Backup do dia" sheet opens once that day (localStorage `healthlog-daily-backup-offered`); never a surprise redirect to Google. Toggle `settings.dailyBackup` (undefined = on) in Ajustes.
  - **Export (owner asked: both buttons export training + diet):** JSON backup (restores everything) and "Exportar planilhas (CSV)" = a .zip (`lib/zip.ts`, `db/exportAll.ts`) with treinos.csv (re-importable), dias, semanas, alimentacao, exercicios_kcal, pesagens, meus_alimentos + LEIA-ME. Both live in `components/ExportButtons.tsx`, shown in Ajustes and in Nutrição → Semanas. Silent background backup isn't possible for a web app.
  - **Google Drive (owner asked for it):** `src/lib/googleDrive.ts`. OAuth implicit flow by full-page **redirect** (no popups: unreliable in installed iOS web apps), scope `drive.file`, uploads JSON (no photos, ≤5 MB multipart) to a "LiftLog Backups" folder, keeps 30 newest. The owner creates the OAuth client ID in Google Cloud (Settings shows the steps and the exact origin/redirect URI); tokens last ~1 h, then the next backup redirects through Google and finishes on return (`lib/driveReturn.ts` runs before the router). Auto-backup after a workout when signed in. Tested only against a simulated Google in Playwright.
  - Without Drive: share sheet (Save to Files/iCloud/Drive app) or download.
- **Two areas** (owner asked; `components/BottomNav.tsx`): **Treino** tabs = Treino (`/`) · Programas · Progresso · Corpo; **Nutrição** tabs = Hoje (`/nutrition`) · Semanas (`/nutrition/semanas`) · Alimentos (`/nutrition/alimentos`) · Corpo. The last nav slot switches area and reopens the last screen there (localStorage `healthlog-area`). Corpo and Ajustes are shared (nav shows the area you came from); Ajustes is the gear in page headers; energy settings live at `/nutrition/gasto` (from "Ajustar" and from Ajustes). Exercise library is under Progresso → Biblioteca.
- **Cofrinho (calorie bank)**: when a later day exists, each past day with food is *closed* (`dayClosures` table, v6): BMR/activity/TEF/goal are frozen into it (`syncClosures`, run by `DayCloser` in App on open/foreground/midnight/new logged dates). Closed days are always computed with their frozen settings, so changing the BMR never rewrites the past; food corrections still count; "Recalcular com os ajustes atuais" re-freezes explicitly. Bank per day = target balance − balance (positive = saved). **The cofrinho is permanent** (owner: "não é da semana"): one running total of closed days since `nutrition.bankSince`, shown in Semanas and on Hoje ("Cofrinho: X", up to the day before); weekly numbers appear only as each week's contribution ("Somou ao cofrinho"). **Reset is manual only** (owner asked: never automatic): "Zerar cofrinho" in Semanas sets `bankSince` = today, keeps `bankSincePrev` for "Desfazer". Backups include `dayClosures`.
- **Weights by week block**: Corpo and Semanas use Sunday–Saturday averages (`lib/weeks.ts` `weeklyWeightBlocks`), not a rolling 7-day average; a finished week's average never drifts. Training stats keep Monday weeks (`stats.ts weekStart`).
- **Programmed weight change** (owner asked): `settings.weightPlan` {start, startWeight, weeklyChange (neg = loss)}, set in Corpo. Straight line from the start (`lib/weeks.ts` `projectedWeight`/`planDiff`/`weekPlanDiff`); each weigh-in and each week's average show "X kg abaixo/acima" (green when on track), dashed grey "Plano" line on the chart. Unit switch converts it.
- **Creatine** (owner asked, "Comecei creatina" card in Corpo): `settings.creatine` freezes the expected water at the start (`lib/creatine.ts`: 1.4% of fat-free mass, range 1–2%, from the last logged body fat % or 20% assumed; matches the 2024 meta-analysis mean +0.86 kg). Ramps up over 28 days (7 with a loading phase). The weight plan adds it (`projectedWeight(plan, date, creatine)`) so it never reads as "acima"; the chart marks the start with a dotted "Creatina" line.

## Architecture

Vite + React 19 + TypeScript (strict), Tailwind v4 (`@theme` tokens in `src/index.css`, dark only), lucide icons, Dexie (IndexedDB), vite-plugin-pwa (generateSW, `registerType: 'prompt'` + update banner), Recharts (lazy-loaded pages), Zod, `@anthropic-ai/sdk` (lazy), `read-excel-file`.

- `src/db/types.ts`: the whole schema (all tables). `src/db/db.ts`: Dexie versions + migrations (v2: 5/3/1 default template; v3: AI model default; v4: nutrition tables `foods`/`foodEntries`/`burns` + `settings.nutrition`; v5: `nutrition.goal`, off by default; v6: `dayClosures`; v7: adds the owner's 5 requested foods from `db/starterFoods.ts` to existing installs, skipping names already saved; v8: Pilsen + IPA beer per 100 ml, same helper). **Add a new `version(n)` for any data migration**; there's a migration test.
- `src/lib/`: pure logic, unit-tested: `program.ts` (week/slot ops), `progression.ts`, `warmup.ts`, `plates.ts`, `e1rm.ts`, `stats.ts` (PR detection, recaps, streaks, moving average), `wrapped.ts`, `workout.ts` (start/finish/swap/sets; `completeSet` computes e1RM + PR flags), `programFormat.ts` / `programExport.ts` (program file format), `historyImport.ts` / `historyStore.ts` (history import, PR recompute, undo, CSV export), `exerciseMatch.ts` (name → library matching), `ai.ts` (Claude structured outputs), `nutrition.ts` (macro kcal, TEF, activity, Mifflin, `daySummary`), `num.ts` (pt-BR number parse/format).
- Nutrition UI: `pages/Nutrition.tsx` (Hoje/Alimentos/Gasto by route), `components/nutrition/Weeks.tsx` (Semanas: cofrinho + week history), `components/nutrition/` (forms, `MacroBreakdown` with dataviz-validated macro colours, dates), `db/nutritionStore.ts` (`useNutrition`, `updateNutrition`, `useDay` (frozen settings for closed days), `useEnergyDays`, `syncClosures`, `refreezeDay`). Backups include the nutrition tables; older backups without them still import.
- Identity across weeks: `dayKey` / `slotKey` are shared by "the same day/exercise slot" in every week; that's what forward edits, "swap for remaining weeks" and progression rely on.
- `SetLog` is one flat row per set, indexed `[exerciseId+completedAt]`; only completed sets carry `completedAt` (so they're the only ones in that index).

## File formats (documented for users; keep docs in sync)

- `docs/PROGRAM_FORMAT.md`: LiftLog Program Format (Markdown + one ```json block, days written once, `rpeRamp`, `deloadWeeks`, `byWeek`). Reader is deliberately lenient (smart quotes, comments, trailing commas). Export → import must round-trip (test).
- `docs/HISTORY_FORMAT.md`: history import. **The AI never rewrites history rows**; it only returns a small column *mapping* from headers + sample rows, and LiftLog converts every row locally. Presets: Strong, Hevy, LiftLog CSV (layouts inferred, not from official docs). Imports are tagged (`importId`), duplicate-safe, undoable; PR flags are recomputed afterwards.

## Claude API usage (`src/lib/ai.ts`)

Browser calls with the user's key (`dangerouslyAllowBrowser: true`); default model `claude-opus-5-5`; `client.beta.messages.parse` + `betaZodOutputFormat` (strict schemas: no unions/records, use `.nullable()`); refusal fallback via `betas: ['server-side-fallback-2026-07-01']`, `fallbacks: 'default'`; system prompts cached. Load the `claude-api` skill before changing this.

## Gotchas learned the hard way

- `Field` in `components/ui.tsx` renders a `<label>`; use `<Field group>` when it contains buttons (a label forwards taps to its first control: tapping "Quads" toggled "Chest").
- `useLiveQuery` returns `undefined` while loading: return `?? null` from queries so "loaded, nothing found" is distinguishable.
- Don't put side effects inside React state updaters (StrictMode double-invokes them); the program builder uses a ref-based autosave.
- iOS only allows `navigator.share` inside a user gesture: prepare files **before** the tap (`BackupButton`).
- Exercise matching must respect equipment in names (`"Incline Bench Press (Dumbbell)"` ≠ barbell incline) and handle Strong/Hevy-style `Name (Equipment)`.
- Number parsing: `62,5` is a decimal comma; `1,234` (comma + 3 digits) is thousands.
- Charts: colours in `components/charts.tsx` were validated (dataviz skill) against the dark surface; keep single-series charts legend-free and the bodyweight chart's dots+line encoding.
- **The owner's phone is Android** (said so; older notes assumed iPhone, keep both working). Android: `navigator.vibrate` is blocked in the background, so the rest notification carries `vibrate` + `renotify` (a fixed tag would otherwise replace it silently). iPhone: no `navigator.vibrate`, background JS is paused, so the rest timer plays the whole rest as ONE audio track (`lib/restAudio.ts`: silence + beeps, started on the ✓ tap, rebuilt on ±15 s, stopped on skip) that iOS keeps playing in the background; it pauses other apps' music, so Settings has "Tocar também com o app em segundo plano" (`restTimerBackground`, default on); the in-app Web Audio chime is skipped while the track plays; notifications need the PWA installed.

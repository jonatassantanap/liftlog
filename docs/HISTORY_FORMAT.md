# Importing workout history

**Settings → Workout history → Import history.** Upload a CSV (or .xlsx) export from another app.

## How it works

LiftLog never asks an AI to rewrite your rows: years of data are too long for a chat reply, and copied numbers can come back wrong. Instead:

1. **Recognised exports** are mapped automatically: Strong, Hevy, and LiftLog's own CSV export. These column layouts are inferred, not taken from official docs; if an export isn't recognised, use step 2.
2. **Any other file:** LiftLog builds a message with your **column headers, ~15 sample rows and the list of exercise names**, not the whole file. Paste it into any AI chat, then paste the reply back. With an Anthropic API key, LiftLog can ask Claude directly (structured output).
3. The reply is a small **mapping**. LiftLog applies it to every row on the phone, then shows a review: workout and set counts, date range, skipped rows, sample workouts, the file's weight unit, and exercise matches you can change.

Imports are tagged, so **Settings → Workout history → Undo** removes one import without touching workouts logged in LiftLog. Re-importing a file skips workouts that already exist (same start minute and name). PR badges are recalculated across all history afterwards.

## Mapping format

```json
{
  "format": "liftlog-history-mapping",
  "version": 1,
  "columns": {
    "date": "Date",            // required: date or date+time of the workout
    "time": null,              // separate time column, if any
    "workout": "Workout Name", // splits several workouts on one day
    "exercise": "Exercise",    // required
    "weight": "Weight",
    "reps": "Reps",            // required
    "rpe": "RPE", "rir": null,
    "setOrder": "Set", "setType": null,
    "notes": "Notes", "duration": "Duration", "endTime": null,
    "unit": null               // per-row kg/lb column
  },
  "dateFormat": "DMY",         // DMY | MDY | YMD | unix-seconds | unix-ms | auto
  "weightUnit": "kg",          // unit of the weight column
  "setTypeValues": { "warmup": ["W"], "drop": ["D"], "failure": [] },
  "exerciseNames": [{ "source": "Supino reto", "liftlog": "Barbell Bench Press" }],
  "notes": ["anything the AI assumed"]
}
```

(Comments above are for explanation; the reader also tolerates them, along with curly quotes and trailing commas.)

### Parsing rules

- **Dates:** ISO (`2023-04-03 18:22`, with or without zone), `04/03/2023` (order from `dateFormat`; `auto` infers it and warns when ambiguous), `3 Apr 2023, 18:22`, `Apr 3, 2023 6:22 PM`, Portuguese/Spanish month names, Unix timestamps. A date without a time becomes noon.
- **Numbers:** `102.5`, `102,5` (decimal comma), `1.234,5`, `1,234` (thousands), `225 lbs`.
- **Durations:** `1h 5m`, `65 min`, `01:05:00`, seconds.
- **Skipped rows:** no exercise name, unreadable date, or no reps (cardio, notes, rest timers). The review lists how many and why.
- **Set types:** warm-up / drop spellings from `setTypeValues` (plus common defaults like `W`, `warmup`, `D`, `dropset`); a letter in the set-order column (Strong's `W`) also counts. Everything else is a working set.
- **Exercise names:** `exerciseNames` first, then LiftLog's matcher (exact names, abbreviations like RDL/OHP/DB, and `Name (Equipment)` as used by Strong/Hevy). Unknown names become custom exercises unless you pick a match.

## Export

**Settings → Workout history → Export CSV** writes every set (`date, workout, exercise, set_order, set_type, weight, unit, reps, rpe, notes, duration_min`). It opens in any spreadsheet and imports back into LiftLog.

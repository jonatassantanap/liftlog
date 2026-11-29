# LiftLog Program Format (v1)

A plain-text way to describe a multi-week program. LiftLog imports it without an API key (**Programs → Import**) and exports it too (**program ⋯ → Export as file**).

The easiest way to produce one is **Programs → Import → Copy instructions**. Paste the instructions into any AI chat; they contain this format and your exercise list.

## File shape

A Markdown document. The text is for humans; LiftLog reads the **first ```json block**. A bare JSON file also works. Common copy/paste damage is tolerated: curly quotes, `//` comments, trailing commas.

## Top level

| Field | Required | Meaning |
|---|---|---|
| `format`, `version` | recommended | `"liftlog-program"`, `1` |
| `name` | yes | Program name |
| `description` | no | Free text |
| `weeks` | yes | Number of weeks, including deloads (1–52) |
| `days` | yes | Training days, written once and repeated every week |
| `progression` | no | `{"type":"double","increment":2.5}` · `"linear"` + `increment` · `"rpe"` + `percentPerRpe` · `"none"` |
| `currentWeek` | no | Week to start on (1-based), for continuing a program part-way |
| `rpeRamp` | no | RPE added to working sets each (non-deload) week |
| `deloadWeeks` | no | e.g. `[6]`. These weeks are flagged as deloads |
| `autoDeload` | no | Default `true`: on deload weeks, halve the sets and lower RPE by 2 (unless that exercise has a `byWeek` entry for that week) |
| `newExercises` | no | Exercises to create if not in the library: `{name, equipment, mechanic, primary[], secondary[]}` |

## Exercises (inside `days[].exercises`)

| Field | Meaning |
|---|---|
| `exercise` | Name. Matched to the library exactly first, then by common abbreviations (RDL, OHP, DB…), then fuzzily. Every match is reviewed before saving |
| `sets` + `reps` | `3` and `"6-10"` / `8` / `"8+"` (AMRAP) |
| `sets` (list) | `[{"reps":"5","rpe":8},{"reps":"8+","type":"amrap"}]`. `type`: `working`, `amrap`, `drop`, `warmup` |
| `rpe` / `rir` | Effort target. RPE 6–10, or reps in reserve (RIR = 10 − RPE) |
| `percent` | % of e1RM instead of RPE |
| `rest` | Seconds (`90`) or text (`"2-3 min"` → upper bound) |
| `superset` | Letter. Adjacent exercises with the same letter form a superset |
| `notes` | Free text |
| `progression` | Per-exercise override |
| `byWeek` | Per-week changes keyed by week number: any of the fields above, `exercise` to rotate, or `{"skip":true}` |

Loads are never in the file; LiftLog suggests them from your history. Barbell warm-ups (5/3/1) are added automatically.

## Example

See [`examples/upper-lower-hypertrophy.md`](examples/upper-lower-hypertrophy.md).

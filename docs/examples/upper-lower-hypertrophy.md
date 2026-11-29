# Upper/Lower Hypertrophy — 6 weeks

Four days a week: two upper and two lower sessions. Effort climbs by half an RPE point each week, and week 6 is a deload.

- **Upper A / Upper B:** horizontal and vertical press and pull, with arm and delt supersets
- **Lower A:** squat focus. **Lower B:** hinge focus.

```json
{
  "format": "liftlog-program",
  "version": 1,
  "name": "Upper/Lower Hypertrophy",
  "description": "4 days/week, 6-week block, RPE ramps +0.5/week, deload in week 6.",
  "weeks": 6,
  "progression": { "type": "double", "increment": 2.5 },
  "rpeRamp": 0.5,
  "deloadWeeks": [6],
  "days": [
    {
      "name": "Upper A",
      "exercises": [
        { "exercise": "Barbell Bench Press", "sets": 3, "reps": "6-8", "rpe": 7, "rest": 180 },
        { "exercise": "Chest-Supported Row", "sets": 3, "reps": "8-12", "rpe": 7, "rest": 120 },
        { "exercise": "Seated Dumbbell Shoulder Press", "sets": 2, "reps": "8-12", "rpe": 7 },
        { "exercise": "Lat Pulldown", "sets": 3, "reps": "10-12", "rpe": 7 },
        { "exercise": "Dumbbell Lateral Raise", "sets": 3, "reps": "12-15", "rpe": 8, "superset": "A", "rest": 60 },
        { "exercise": "Triceps Pushdown", "sets": 3, "reps": "10-15", "rpe": 8, "superset": "A", "rest": 60 }
      ]
    },
    {
      "name": "Lower A",
      "exercises": [
        { "exercise": "Back Squat", "sets": 3, "reps": "5-7", "rpe": 7, "rest": 240,
          "byWeek": { "4": { "sets": 4 }, "5": { "sets": 4, "reps": "4-6", "rpe": 8.5 } } },
        { "exercise": "Romanian Deadlift", "sets": 3, "reps": "8-10", "rir": 3, "rest": 180 },
        { "exercise": "Leg Extension", "sets": 3, "reps": "12-15", "rpe": 8 },
        { "exercise": "Seated Leg Curl", "sets": [
          { "reps": "10-12", "rpe": 8 }, { "reps": "10-12", "rpe": 9 }, { "reps": "12+", "type": "drop" } ] },
        { "exercise": "Standing Calf Raise", "sets": 3, "reps": "10-15", "rpe": 8 }
      ]
    },
    {
      "name": "Upper B",
      "exercises": [
        { "exercise": "Overhead Press", "sets": 3, "reps": "6-8", "rpe": 7, "rest": 180 },
        { "exercise": "Pull-Up", "sets": 3, "reps": "6-10", "rpe": 7, "rest": 150 },
        { "exercise": "Incline Dumbbell Press", "sets": 3, "reps": "8-12", "rpe": 7 },
        { "exercise": "Seated Cable Row", "sets": 3, "reps": "10-12", "rpe": 7 },
        { "exercise": "Incline Dumbbell Curl", "sets": 3, "reps": "10-12", "rpe": 8, "superset": "B", "rest": 60 },
        { "exercise": "Face Pull", "sets": 3, "reps": "15-20", "rpe": 8, "superset": "B", "rest": 60 }
      ]
    },
    {
      "name": "Lower B",
      "exercises": [
        { "exercise": "Deadlift", "sets": 3, "reps": "4-6", "rpe": 7, "rest": 240 },
        { "exercise": "Bulgarian Split Squat", "sets": 3, "reps": "8-10", "rpe": 7 },
        { "exercise": "Barbell Hip Thrust", "sets": 3, "reps": "8-12", "rpe": 8 },
        { "exercise": "Lying Leg Curl", "sets": 3, "reps": "10-12", "rpe": 8 },
        { "exercise": "Hanging Leg Raise", "sets": 3, "reps": "10-15", "rpe": 8 }
      ]
    }
  ]
}
```

import type { Equipment, Exercise, Mechanic, MuscleGroup } from './types';

type Row = [name: string, equipment: Equipment, mechanic: Mechanic, primary: MuscleGroup[], secondary: MuscleGroup[]];

const C: Mechanic = 'compound';
const I: Mechanic = 'isolation';

const LIBRARY: Row[] = [
  // Chest
  ['Barbell Bench Press', 'barbell', C, ['chest'], ['front_delts', 'triceps']],
  ['Incline Barbell Bench Press', 'barbell', C, ['chest', 'front_delts'], ['triceps']],
  ['Close-Grip Bench Press', 'barbell', C, ['triceps', 'chest'], ['front_delts']],
  ['Dumbbell Bench Press', 'dumbbell', C, ['chest'], ['front_delts', 'triceps']],
  ['Incline Dumbbell Press', 'dumbbell', C, ['chest', 'front_delts'], ['triceps']],
  ['Smith Machine Incline Press', 'smith', C, ['chest', 'front_delts'], ['triceps']],
  ['Machine Chest Press', 'machine', C, ['chest'], ['front_delts', 'triceps']],
  ['Dumbbell Fly', 'dumbbell', I, ['chest'], ['front_delts']],
  ['Cable Fly', 'cable', I, ['chest'], ['front_delts']],
  ['Pec Deck', 'machine', I, ['chest'], []],
  ['Dip', 'bodyweight', C, ['chest', 'triceps'], ['front_delts']],
  ['Push-Up', 'bodyweight', C, ['chest'], ['triceps', 'front_delts', 'abs']],
  // Back
  ['Deadlift', 'barbell', C, ['hamstrings', 'glutes', 'lower_back'], ['upper_back', 'traps', 'forearms', 'quads']],
  ['Barbell Row', 'barbell', C, ['upper_back', 'lats'], ['rear_delts', 'biceps', 'lower_back']],
  ['Pendlay Row', 'barbell', C, ['upper_back', 'lats'], ['rear_delts', 'biceps', 'lower_back']],
  ['Dumbbell Row', 'dumbbell', C, ['lats', 'upper_back'], ['rear_delts', 'biceps']],
  ['Chest-Supported Row', 'machine', C, ['upper_back', 'lats'], ['rear_delts', 'biceps']],
  ['Seated Cable Row', 'cable', C, ['upper_back', 'lats'], ['rear_delts', 'biceps']],
  ['T-Bar Row', 'barbell', C, ['upper_back', 'lats'], ['rear_delts', 'biceps', 'lower_back']],
  ['Pull-Up', 'bodyweight', C, ['lats'], ['biceps', 'upper_back']],
  ['Chin-Up', 'bodyweight', C, ['lats', 'biceps'], ['upper_back']],
  ['Lat Pulldown', 'cable', C, ['lats'], ['biceps', 'upper_back']],
  ['Close-Grip Lat Pulldown', 'cable', C, ['lats'], ['biceps', 'upper_back']],
  ['Straight-Arm Pulldown', 'cable', I, ['lats'], []],
  ['Machine Pullover', 'machine', I, ['lats'], ['chest']],
  ['Rack Pull', 'barbell', C, ['upper_back', 'traps', 'lower_back'], ['glutes', 'hamstrings', 'forearms']],
  ['Barbell Shrug', 'barbell', I, ['traps'], ['forearms']],
  ['Dumbbell Shrug', 'dumbbell', I, ['traps'], ['forearms']],
  ['Back Extension', 'bodyweight', I, ['lower_back', 'glutes'], ['hamstrings']],
  // Shoulders
  ['Overhead Press', 'barbell', C, ['front_delts'], ['side_delts', 'triceps', 'upper_back']],
  ['Seated Dumbbell Shoulder Press', 'dumbbell', C, ['front_delts'], ['side_delts', 'triceps']],
  ['Machine Shoulder Press', 'machine', C, ['front_delts'], ['side_delts', 'triceps']],
  ['Dumbbell Lateral Raise', 'dumbbell', I, ['side_delts'], []],
  ['Cable Lateral Raise', 'cable', I, ['side_delts'], []],
  ['Machine Lateral Raise', 'machine', I, ['side_delts'], []],
  ['Rear Delt Fly', 'dumbbell', I, ['rear_delts'], ['upper_back']],
  ['Reverse Pec Deck', 'machine', I, ['rear_delts'], ['upper_back']],
  ['Face Pull', 'cable', I, ['rear_delts', 'upper_back'], ['traps']],
  ['Upright Row', 'barbell', C, ['side_delts', 'traps'], ['biceps']],
  // Arms
  ['Barbell Curl', 'barbell', I, ['biceps'], ['forearms']],
  ['EZ-Bar Curl', 'ez_bar', I, ['biceps'], ['forearms']],
  ['Dumbbell Curl', 'dumbbell', I, ['biceps'], ['forearms']],
  ['Incline Dumbbell Curl', 'dumbbell', I, ['biceps'], []],
  ['Hammer Curl', 'dumbbell', I, ['biceps', 'forearms'], []],
  ['Preacher Curl', 'ez_bar', I, ['biceps'], []],
  ['Cable Curl', 'cable', I, ['biceps'], ['forearms']],
  ['Bayesian Cable Curl', 'cable', I, ['biceps'], []],
  ['Triceps Pushdown', 'cable', I, ['triceps'], []],
  ['Overhead Cable Triceps Extension', 'cable', I, ['triceps'], []],
  ['Skull Crusher', 'ez_bar', I, ['triceps'], []],
  ['Dumbbell Overhead Triceps Extension', 'dumbbell', I, ['triceps'], []],
  ['Wrist Curl', 'dumbbell', I, ['forearms'], []],
  // Legs
  ['Back Squat', 'barbell', C, ['quads', 'glutes'], ['adductors', 'lower_back', 'hamstrings']],
  ['Front Squat', 'barbell', C, ['quads'], ['glutes', 'upper_back', 'abs']],
  ['Safety Bar Squat', 'barbell', C, ['quads', 'glutes'], ['upper_back', 'adductors']],
  ['Hack Squat', 'machine', C, ['quads'], ['glutes']],
  ['Leg Press', 'machine', C, ['quads', 'glutes'], ['adductors']],
  ['Smith Machine Squat', 'smith', C, ['quads', 'glutes'], ['adductors']],
  ['Goblet Squat', 'dumbbell', C, ['quads', 'glutes'], ['abs']],
  ['Bulgarian Split Squat', 'dumbbell', C, ['quads', 'glutes'], ['adductors']],
  ['Walking Lunge', 'dumbbell', C, ['quads', 'glutes'], ['adductors', 'hamstrings']],
  ['Leg Extension', 'machine', I, ['quads'], []],
  ['Romanian Deadlift', 'barbell', C, ['hamstrings', 'glutes'], ['lower_back', 'forearms']],
  ['Dumbbell Romanian Deadlift', 'dumbbell', C, ['hamstrings', 'glutes'], ['lower_back']],
  ['Stiff-Leg Deadlift', 'barbell', C, ['hamstrings'], ['glutes', 'lower_back']],
  ['Trap Bar Deadlift', 'trap_bar', C, ['quads', 'glutes', 'hamstrings'], ['upper_back', 'traps', 'forearms']],
  ['Sumo Deadlift', 'barbell', C, ['glutes', 'adductors', 'hamstrings'], ['quads', 'lower_back', 'upper_back']],
  ['Good Morning', 'barbell', C, ['hamstrings', 'lower_back'], ['glutes']],
  ['Seated Leg Curl', 'machine', I, ['hamstrings'], []],
  ['Lying Leg Curl', 'machine', I, ['hamstrings'], ['calves']],
  ['Nordic Curl', 'bodyweight', I, ['hamstrings'], []],
  ['Barbell Hip Thrust', 'barbell', C, ['glutes'], ['hamstrings']],
  ['Glute Bridge', 'barbell', I, ['glutes'], ['hamstrings']],
  ['Cable Pull-Through', 'cable', C, ['glutes', 'hamstrings'], []],
  ['Hip Adduction Machine', 'machine', I, ['adductors'], []],
  ['Hip Abduction Machine', 'machine', I, ['abductors'], ['glutes']],
  ['Standing Calf Raise', 'machine', I, ['calves'], []],
  ['Seated Calf Raise', 'machine', I, ['calves'], []],
  ['Leg Press Calf Raise', 'machine', I, ['calves'], []],
  // Core
  ['Hanging Leg Raise', 'bodyweight', I, ['abs'], ['obliques']],
  ['Cable Crunch', 'cable', I, ['abs'], []],
  ['Ab Wheel Rollout', 'other', I, ['abs'], ['lats']],
  ['Plank', 'bodyweight', I, ['abs'], ['obliques']],
  ['Pallof Press', 'cable', I, ['obliques', 'abs'], []],
  ['Decline Sit-Up', 'bodyweight', I, ['abs'], []],
  // Other
  ['Farmer\'s Carry', 'dumbbell', C, ['forearms', 'traps'], ['abs', 'glutes']],
  ['Kettlebell Swing', 'kettlebell', C, ['glutes', 'hamstrings'], ['lower_back', 'abs']],
  ['Neck Curl', 'other', I, ['neck'], []],
];

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/'/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

export function seedExercises(now = Date.now()): Exercise[] {
  return LIBRARY.map(([name, equipment, mechanic, primaryMuscles, secondaryMuscles]) => ({
    id: `ex_${slugify(name)}`,
    name,
    equipment,
    mechanic,
    primaryMuscles,
    secondaryMuscles,
    isCustom: false,
    archived: false,
    createdAt: now,
    updatedAt: now,
  }));
}

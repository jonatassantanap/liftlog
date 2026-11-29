import type { Equipment, MuscleGroup, SetType } from '../db/types';

export const MUSCLE_LABEL: Record<MuscleGroup, string> = {
  chest: 'Chest',
  lats: 'Lats',
  upper_back: 'Upper back',
  traps: 'Traps',
  front_delts: 'Front delts',
  side_delts: 'Side delts',
  rear_delts: 'Rear delts',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  abs: 'Abs',
  obliques: 'Obliques',
  lower_back: 'Lower back',
  glutes: 'Glutes',
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  adductors: 'Adductors',
  abductors: 'Abductors',
  calves: 'Calves',
  neck: 'Neck',
};

export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  barbell: 'Barbell',
  dumbbell: 'Dumbbell',
  machine: 'Machine',
  cable: 'Cable',
  smith: 'Smith machine',
  bodyweight: 'Bodyweight',
  kettlebell: 'Kettlebell',
  ez_bar: 'EZ bar',
  trap_bar: 'Trap bar',
  band: 'Band',
  other: 'Other',
};

export const SET_TYPE_LABEL: Record<SetType, string> = {
  warmup: 'Warm-up',
  working: 'Working',
  drop: 'Drop set',
  amrap: 'AMRAP',
};

export const SET_TYPE_SHORT: Record<SetType, string> = {
  warmup: 'W',
  working: '',
  drop: 'D',
  amrap: 'A',
};

/** Equipment that loads plates on a bar (plate calculator eligible). */
export const PLATE_LOADED: Equipment[] = ['barbell', 'ez_bar', 'trap_bar', 'smith'];

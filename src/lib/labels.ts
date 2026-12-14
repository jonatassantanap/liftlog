import type { Equipment, MuscleGroup, SetType } from '../db/types';

export const MUSCLE_LABEL: Record<MuscleGroup, string> = {
  chest: 'Peito',
  lats: 'Dorsais',
  upper_back: 'Costas (alta)',
  traps: 'Trapézio',
  front_delts: 'Deltoide anterior',
  side_delts: 'Deltoide lateral',
  rear_delts: 'Deltoide posterior',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  forearms: 'Antebraços',
  abs: 'Abdômen',
  obliques: 'Oblíquos',
  lower_back: 'Lombar',
  glutes: 'Glúteos',
  quads: 'Quadríceps',
  hamstrings: 'Posteriores de coxa',
  adductors: 'Adutores',
  abductors: 'Abdutores',
  calves: 'Panturrilhas',
  neck: 'Pescoço',
};

/** English equipment names: used in AI prompts and program files (exercise names are English). */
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

/** Equipment names shown in the app. */
export const EQUIPMENT_PT: Record<Equipment, string> = {
  barbell: 'Barra',
  dumbbell: 'Halteres',
  machine: 'Máquina',
  cable: 'Polia / cabo',
  smith: 'Smith',
  bodyweight: 'Peso corporal',
  kettlebell: 'Kettlebell',
  ez_bar: 'Barra W (EZ)',
  trap_bar: 'Trap bar',
  band: 'Elástico',
  other: 'Outro',
};

export const SET_TYPE_LABEL: Record<SetType, string> = {
  warmup: 'Aquecimento',
  working: 'Válida',
  drop: 'Drop set',
  amrap: 'AMRAP',
};

export const SET_TYPE_SHORT: Record<SetType, string> = {
  warmup: 'Aq',
  working: '',
  drop: 'D',
  amrap: 'A',
};

/** Equipment that loads plates on a bar (plate calculator eligible). */
export const PLATE_LOADED: Equipment[] = ['barbell', 'ez_bar', 'trap_bar', 'smith'];

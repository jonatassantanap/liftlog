import { useState } from 'react';
import { db } from '../db/db';
import { EQUIPMENT, MUSCLE_GROUPS, type Equipment, type Exercise, type Mechanic, type MuscleGroup } from '../db/types';
import { uid } from '../lib/id';
import { EQUIPMENT_LABEL, MUSCLE_LABEL } from '../lib/labels';
import { Button, Chip, Field, Input, Modal, NumberInput, Select } from './ui';

interface Props {
  open: boolean;
  exercise?: Exercise | null;
  onClose: () => void;
  onSaved?: (ex: Exercise) => void;
}

export function ExerciseFormModal({ open, exercise, onClose, onSaved }: Props) {
  // Remount the inner form whenever the target changes so state resets.
  return (
    <Modal open={open} onClose={onClose} title={exercise ? 'Edit exercise' : 'New exercise'}>
      {open && <ExerciseFormBody key={exercise?.id ?? 'new'} exercise={exercise} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}

function ExerciseFormBody({ exercise, onClose, onSaved }: Omit<Props, 'open'>) {
  const [name, setName] = useState(exercise?.name ?? '');
  const [equipment, setEquipment] = useState<Equipment>(exercise?.equipment ?? 'barbell');
  const [mechanic, setMechanic] = useState<Mechanic>(exercise?.mechanic ?? 'compound');
  const [primary, setPrimary] = useState<MuscleGroup[]>(exercise?.primaryMuscles ?? []);
  const [secondary, setSecondary] = useState<MuscleGroup[]>(exercise?.secondaryMuscles ?? []);
  const [rest, setRest] = useState<number | undefined>(exercise?.defaultRestSec);
  const [inc, setInc] = useState<number | undefined>(exercise?.weightIncrement);
  const [notes, setNotes] = useState(exercise?.notes ?? '');
  const [tm, setTm] = useState<number | undefined>(exercise?.trainingMax);
  const [error, setError] = useState('');

  const toggle = (list: MuscleGroup[], set: (v: MuscleGroup[]) => void, m: MuscleGroup, other: MuscleGroup[], setOther: (v: MuscleGroup[]) => void) => {
    if (list.includes(m)) set(list.filter((x) => x !== m));
    else {
      set([...list, m]);
      if (other.includes(m)) setOther(other.filter((x) => x !== m));
    }
  };

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setError('Name is required');
    if (!primary.length) return setError('Pick at least one primary muscle');
    const dupe = await db.exercises.filter((e) => e.name.toLowerCase() === trimmed.toLowerCase() && e.id !== exercise?.id).first();
    if (dupe) return setError(`"${dupe.name}" already exists`);
    const now = Date.now();
    const ex: Exercise = {
      id: exercise?.id ?? `custom_${uid()}`,
      name: trimmed,
      equipment,
      mechanic,
      primaryMuscles: primary,
      secondaryMuscles: secondary,
      defaultRestSec: rest,
      weightIncrement: inc,
      trainingMax: tm,
      notes: notes.trim() || undefined,
      isCustom: exercise?.isCustom ?? true,
      archived: exercise?.archived ?? false,
      createdAt: exercise?.createdAt ?? now,
      updatedAt: now,
    };
    await db.exercises.put(ex);
    onSaved?.(ex);
    onClose();
  };

  return (
    <div className="space-y-5">
      <Field label="Name">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Pin Squat" autoFocus={!exercise} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Equipment">
          <Select value={equipment} onChange={(e) => setEquipment(e.target.value as Equipment)}>
            {EQUIPMENT.map((eq) => (
              <option key={eq} value={eq}>
                {EQUIPMENT_LABEL[eq]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Type">
          <Select value={mechanic} onChange={(e) => setMechanic(e.target.value as Mechanic)}>
            <option value="compound">Compound</option>
            <option value="isolation">Isolation</option>
          </Select>
        </Field>
      </div>
      <Field group label="Primary muscles">
        <div className="flex flex-wrap gap-1.5">
          {MUSCLE_GROUPS.map((m) => (
            <Chip key={m} active={primary.includes(m)} onClick={() => toggle(primary, setPrimary, m, secondary, setSecondary)}>
              {MUSCLE_LABEL[m]}
            </Chip>
          ))}
        </div>
      </Field>
      <Field group label="Secondary muscles">
        <div className="flex flex-wrap gap-1.5">
          {MUSCLE_GROUPS.map((m) => (
            <Chip key={m} active={secondary.includes(m)} onClick={() => toggle(secondary, setSecondary, m, primary, setPrimary)}>
              {MUSCLE_LABEL[m]}
            </Chip>
          ))}
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Rest (sec)" hint="Blank = global default">
          <NumberInput value={rest} onValue={setRest} min={0} step={15} className="h-11" />
        </Field>
        <Field label="Weight step" hint="Blank = program rule">
          <NumberInput value={inc} onValue={setInc} min={0} step={0.5} className="h-11" />
        </Field>
      </div>
      {mechanic === 'compound' && (
        <Field label="Training max (5/3/1 warm-ups)" hint="Blank = worked out as 90% of your best recent estimated 1-rep max.">
          <NumberInput value={tm} onValue={setTm} min={0} step={2.5} className="h-11" />
        </Field>
      )}
      <Field label="Notes / cues">
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="w-full rounded-xl border border-line bg-bg p-3 text-[15px] outline-none focus:border-accent"
          placeholder="Setup, grip, seat position…"
        />
      </Field>
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <Button className="flex-1" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" className="flex-1" onClick={save}>
          Save
        </Button>
      </div>
    </div>
  );
}

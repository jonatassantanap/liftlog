import { useState } from 'react';
import { db } from '../db/db';
import { EQUIPMENT, MUSCLE_GROUPS, type Equipment, type Exercise, type Mechanic, type MuscleGroup } from '../db/types';
import { setDefaultRest } from '../lib/workout';
import { uid } from '../lib/id';
import { EQUIPMENT_PT, MUSCLE_LABEL } from '../lib/labels';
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
    <Modal open={open} onClose={onClose} title={exercise ? 'Editar exercício' : 'Novo exercício'}>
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
    if (!trimmed) return setError('O nome é obrigatório');
    if (!primary.length) return setError('Escolha pelo menos um músculo principal');
    const dupe = await db.exercises.filter((e) => e.name.toLowerCase() === trimmed.toLowerCase() && e.id !== exercise?.id).first();
    if (dupe) return setError(`"${dupe.name}" já existe`);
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
    // Changing the rest here also beats the rest written in programs.
    if (exercise && rest != null && rest !== exercise.defaultRestSec) await setDefaultRest(ex.id, rest);
    onSaved?.(ex);
    onClose();
  };

  return (
    <div className="space-y-5">
      <Field label="Nome">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Agachamento no pino" autoFocus={!exercise} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Equipamento">
          <Select value={equipment} onChange={(e) => setEquipment(e.target.value as Equipment)}>
            {EQUIPMENT.map((eq) => (
              <option key={eq} value={eq}>
                {EQUIPMENT_PT[eq]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Tipo">
          <Select value={mechanic} onChange={(e) => setMechanic(e.target.value as Mechanic)}>
            <option value="compound">Composto</option>
            <option value="isolation">Isolado</option>
          </Select>
        </Field>
      </div>
      <Field group label="Músculos principais">
        <div className="flex flex-wrap gap-1.5">
          {MUSCLE_GROUPS.map((m) => (
            <Chip key={m} active={primary.includes(m)} onClick={() => toggle(primary, setPrimary, m, secondary, setSecondary)}>
              {MUSCLE_LABEL[m]}
            </Chip>
          ))}
        </div>
      </Field>
      <Field group label="Músculos secundários">
        <div className="flex flex-wrap gap-1.5">
          {MUSCLE_GROUPS.map((m) => (
            <Chip key={m} active={secondary.includes(m)} onClick={() => toggle(secondary, setSecondary, m, primary, setPrimary)}>
              {MUSCLE_LABEL[m]}
            </Chip>
          ))}
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Descanso (seg)" hint="Vazio = padrão geral">
          <NumberInput value={rest} onValue={setRest} min={0} step={15} className="h-11" />
        </Field>
        <Field label="Incremento de carga" hint="Vazio = regra do programa">
          <NumberInput value={inc} onValue={setInc} min={0} step={0.5} className="h-11" />
        </Field>
      </div>
      {mechanic === 'compound' && (
        <Field label="Training max (aquecimento 5/3/1)" hint="Vazio = calculado como 90% do seu melhor 1RM estimado recente.">
          <NumberInput value={tm} onValue={setTm} min={0} step={2.5} className="h-11" />
        </Field>
      )}
      <Field label="Notas / dicas">
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="w-full rounded-xl border border-line bg-bg p-3 text-[15px] outline-none focus:border-accent"
          placeholder="Posição, pegada, ajuste do banco…"
        />
      </Field>
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <Button className="flex-1" onClick={onClose}>
          Cancelar
        </Button>
        <Button variant="primary" className="flex-1" onClick={save}>
          Salvar
        </Button>
      </div>
    </div>
  );
}

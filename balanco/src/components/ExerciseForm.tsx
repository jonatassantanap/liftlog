import { useState } from 'react';
import { formatLong, uid } from '../lib/dates';
import { parseNum, toField } from '../lib/format';
import type { Exercise } from '../lib/types';
import { useStore } from '../store';
import { Button, Field, NumInput, Sheet, inputClass } from './ui';

export const EXERCISE_SUGGESTIONS = ['Musculação', 'Caminhada', 'Corrida', 'Bicicleta', 'Natação', 'Futebol', 'HIIT', 'Yoga'];

export function ExerciseForm({ date, exercise, onClose }: { date: string; exercise?: Exercise; onClose: () => void }) {
  const { update } = useStore();
  const [name, setName] = useState(exercise?.name ?? '');
  const [kcal, setKcal] = useState(toField(exercise?.kcal ?? null, 0));
  const [dur, setDur] = useState(toField(exercise?.durationMin ?? null, 0));
  const [error, setError] = useState('');

  const submit = () => {
    const k = parseNum(kcal);
    if (k === null || k < 0) return setError('Informe as calorias gastas.');
    const d = parseNum(dur);
    const item: Exercise = {
      id: exercise?.id ?? uid(),
      date: exercise?.date ?? date,
      name: name.trim() || 'Exercício',
      kcal: Math.round(k),
      durationMin: d !== null && d > 0 ? d : null,
      createdAt: exercise?.createdAt ?? Date.now(),
    };
    update((s) => ({ ...s, exercises: exercise ? s.exercises.map((x) => (x.id === item.id ? item : x)) : [...s.exercises, item] }));
    onClose();
  };

  const remove = () => {
    if (!exercise) return;
    update((s) => ({ ...s, exercises: s.exercises.filter((x) => x.id !== exercise.id) }));
    onClose();
  };

  return (
    <Sheet
      open
      title={exercise ? 'Editar exercício' : 'Adicionar exercício'}
      onClose={onClose}
      footer={
        <>
          {exercise && (
            <Button variant="danger" onClick={remove}>
              Excluir
            </Button>
          )}
          <Button variant="ghost" className="ml-auto" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={submit}>
            Salvar
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p className="text-sm text-slate-500">Dia: {formatLong(exercise?.date ?? date)}</p>
        <Field label="Nome / tipo">
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Corrida" list="exercise-suggestions" />
          <datalist id="exercise-suggestions">
            {EXERCISE_SUGGESTIONS.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Calorias gastas">
            <NumInput value={kcal} onChange={setKcal} suffix="kcal" autoFocus={!exercise} />
          </Field>
          <Field label="Duração (opcional)">
            <NumInput value={dur} onChange={setDur} suffix="min" />
          </Field>
        </div>
        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}

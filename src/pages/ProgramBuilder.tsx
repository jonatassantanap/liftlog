import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  CopyPlus,
  Dumbbell,
  Link2,
  MoreHorizontal,
  Plus,
  Repeat,
  Settings2,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ExercisePickerModal, useExerciseMap } from '../components/ExerciseBrowser';
import { Button, Card, Chip, Field, IconButton, Input, Modal, NumberInput, PageHeader, Select, cx } from '../components/ui';
import { db } from '../db/db';
import { useSettings } from '../db/hooks';
import type { Program, ProgramDay, ProgramExercise, ProgressionRule, SetPrescription, SetType, Settings } from '../db/types';
import { uid } from '../lib/id';
import { SET_TYPE_LABEL, SET_TYPE_SHORT } from '../lib/labels';
import {
  addDayToAllWeeks,
  addWeek,
  applyRpeRamp,
  cloneSlotKeepKey,
  copyWeekForward,
  duplicateDayAsNew,
  makeDeload,
  newSet,
  newSlot,
  removeDayFromAllWeeks,
  removeWeek,
  summarizeSets,
  SUPERSET_LABELS,
} from '../lib/program';

type Scope = 'week' | 'forward';
type DayOp = (day: ProgramDay) => ProgramDay;

const SUPERSET_COLORS: Record<string, string> = {
  A: 'border-l-sky-400',
  B: 'border-l-fuchsia-400',
  C: 'border-l-amber-400',
  D: 'border-l-emerald-400',
  E: 'border-l-rose-400',
  F: 'border-l-violet-400',
};
const SUPERSET_TEXT: Record<string, string> = {
  A: 'text-sky-400',
  B: 'text-fuchsia-400',
  C: 'text-amber-400',
  D: 'text-emerald-400',
  E: 'text-rose-400',
  F: 'text-violet-400',
};

// ---------------------------------------------------------------- autosaving program state

function useProgramDraft(id: string) {
  const [program, setProgram] = useState<Program | null | undefined>(undefined);
  const [saved, setSaved] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<Program | null>(null);

  useEffect(() => {
    db.programs.get(id).then((p) => {
      latest.current = p ?? null;
      setProgram(p ?? null);
    });
  }, [id]);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (latest.current) {
      await db.programs.put({ ...latest.current, updatedAt: Date.now() });
      setSaved(true);
    }
  }, []);

  // Flush pending changes on unmount / tab hide
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      flush();
    };
  }, [flush]);

  const update = useCallback(
    (fn: (p: Program) => Program) => {
      if (!latest.current) return;
      const next = fn(latest.current);
      latest.current = next;
      setProgram(next);
      setSaved(false);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, 500);
    },
    [flush],
  );

  return { program, update, saved };
}

// ---------------------------------------------------------------- page

export default function ProgramBuilderPage() {
  const { id = '' } = useParams();
  const { program, update, saved } = useProgramDraft(id);
  const settings = useSettings();
  const exMap = useExerciseMap();
  const [weekIdx, setWeekIdx] = useState(0);
  const [scope, setScope] = useState<Scope>('forward');
  const [showMeta, setShowMeta] = useState(false);
  const [weekMenu, setWeekMenu] = useState(false);
  const [picker, setPicker] = useState<{ dayKey: string; slotKey?: string } | null>(null);

  if (program === undefined) return null;
  if (program === null)
    return (
      <div className="p-8 text-center">
        <p className="mb-4">Programa não encontrado.</p>
        <Link to="/programs" className="text-accent">
          Voltar para programas
        </Link>
      </div>
    );

  const wi = Math.min(weekIdx, program.weeks.length - 1);
  const week = program.weeks[wi];

  /** Apply an op to a day in the selected week (and later non-deload weeks if scope=forward). */
  const editDay = (dayKey: string, op: DayOp) =>
    update((p) => ({
      ...p,
      weeks: p.weeks.map((w, i) => {
        const hit = i === wi || (scope === 'forward' && i > wi && !w.isDeload);
        return hit ? { ...w, days: w.days.map((d) => (d.dayKey === dayKey ? op(d) : d)) } : w;
      }),
    }));

  const editSlot = (dayKey: string, slotKey: string, fn: (s: ProgramExercise) => ProgramExercise) =>
    editDay(dayKey, (d) => ({ ...d, exercises: d.exercises.map((e) => (e.slotKey === slotKey ? fn(e) : e)) }));

  const onPick = (exerciseId: string) => {
    if (!picker) return;
    if (picker.slotKey) {
      editSlot(picker.dayKey, picker.slotKey, (s) => ({ ...s, exerciseId }));
    } else {
      const slot = newSlot(exerciseId);
      const ex = exMap.get(exerciseId);
      if (ex?.mechanic === 'isolation') slot.sets = slot.sets.map((s) => ({ ...s, repMin: 10, repMax: 15 }));
      else slot.sets = slot.sets.map((s) => ({ ...s, repMin: 6, repMax: 10 }));
      editDay(picker.dayKey, (d) => ({ ...d, exercises: [...d.exercises, cloneSlotKeepKey(slot)] }));
    }
  };

  const renameDayAll = (dayKey: string, name: string) =>
    update((p) => ({
      ...p,
      weeks: p.weeks.map((w) => ({ ...w, days: w.days.map((d) => (d.dayKey === dayKey ? { ...d, name } : d)) })),
    }));

  const moveDayAll = (dayKey: string, dir: -1 | 1) =>
    update((p) => ({
      ...p,
      weeks: p.weeks.map((w) => {
        const i = w.days.findIndex((d) => d.dayKey === dayKey);
        const j = i + dir;
        if (i < 0 || j < 0 || j >= w.days.length) return w;
        const days = [...w.days];
        [days[i], days[j]] = [days[j], days[i]];
        return { ...w, days };
      }),
    }));

  const duplicateDayAll = (dayKey: string) =>
    update((p) => {
      // Same new keys in every week so the copy behaves as one training day.
      const keyMap = new Map<string, string>();
      const newDayKey = uid();
      return {
        ...p,
        weeks: p.weeks.map((w) => {
          const src = w.days.find((d) => d.dayKey === dayKey);
          if (!src) return w;
          const copy = duplicateDayAsNew(src);
          copy.dayKey = newDayKey;
          copy.exercises = copy.exercises.map((e, idx) => {
            const k = src.exercises[idx].slotKey;
            if (!keyMap.has(k)) keyMap.set(k, uid());
            return { ...e, slotKey: keyMap.get(k)! };
          });
          const i = w.days.indexOf(src);
          return { ...w, days: [...w.days.slice(0, i + 1), copy, ...w.days.slice(i + 1)] };
        }),
      };
    });

  return (
    <>
      <PageHeader
        left={
          <Link to="/programs" className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-lg hover:bg-surface-2" aria-label="Voltar">
            <ArrowLeft size={20} />
          </Link>
        }
        title={program.name}
        right={
          <>
            <span className={cx('text-xs', saved ? 'text-zinc-500' : 'text-amber-400')}>{saved ? 'Salvo' : 'Salvando…'}</span>
            <IconButton label="Configurações do programa" onClick={() => setShowMeta(true)}>
              <Settings2 size={20} />
            </IconButton>
          </>
        }
      />

      {/* Week tabs */}
      <div className="sticky top-14 z-10 border-b border-line/60 bg-bg/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center gap-1.5 overflow-x-auto px-4 py-2 [scrollbar-width:none]">
          {program.weeks.map((w, i) => (
            <Chip key={w.id} active={i === wi} onClick={() => setWeekIdx(i)}>
              {w.name || `S${i + 1}`}
              {w.isDeload && <span className="ml-1 text-[10px] font-bold opacity-70">DL</span>}
            </Chip>
          ))}
          <IconButton label="Adicionar semana" onClick={() => update(addWeek)} className="h-8 w-8">
            <Plus size={18} />
          </IconButton>
          <div className="flex-1" />
          <IconButton label="Ferramentas da semana" onClick={() => setWeekMenu(true)} className="h-8 w-8">
            <MoreHorizontal size={18} />
          </IconButton>
        </div>
        <div className="mx-auto flex max-w-2xl items-center gap-2 px-4 pb-2 text-xs">
          <span className="text-muted">Edições valem para:</span>
          <div className="flex rounded-lg bg-surface-2 p-0.5">
            {(['week', 'forward'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setScope(s)}
                className={cx('rounded-md px-2.5 py-1 font-semibold', scope === s ? 'bg-zinc-100 text-zinc-900' : 'text-zinc-400')}
              >
                {s === 'week' ? `Só a semana ${wi + 1}` : `S${wi + 1} → S${program.weeks.length}`}
              </button>
            ))}
          </div>
          {scope === 'forward' && program.weeks.some((w, i) => i > wi && w.isDeload) && (
            <span className="text-zinc-500">(deloads ficam de fora)</span>
          )}
        </div>
      </div>

      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        {week.isDeload && (
          <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-sm text-sky-300">
            Semana de deload: as edições aqui ficam só nesta semana.
          </div>
        )}

        {week.days.map((day, di) => (
          <DayCard
            key={day.id}
            day={day}
            isFirst={di === 0}
            isLast={di === week.days.length - 1}
            settings={settings}
            exName={(id) => exMap.get(id)?.name ?? 'Exercício desconhecido'}
            onRename={(name) => renameDayAll(day.dayKey, name)}
            onMove={(dir) => moveDayAll(day.dayKey, dir)}
            onDuplicate={() => duplicateDayAll(day.dayKey)}
            onDelete={() => {
              if (confirm(`Excluir "${day.name}" de todas as semanas?`)) update((p) => removeDayFromAllWeeks(p, day.dayKey));
            }}
            onAddExercise={() => setPicker({ dayKey: day.dayKey })}
            onSwapExercise={(slotKey) => setPicker({ dayKey: day.dayKey, slotKey })}
            editDay={(op) => editDay(day.dayKey, op)}
            editSlot={(slotKey, fn) => editSlot(day.dayKey, slotKey, fn)}
          />
        ))}

        <Button className="w-full" onClick={() => update((p) => addDayToAllWeeks(p, `Dia ${week.days.length + 1}`))}>
          <Plus size={18} /> Adicionar dia de treino
        </Button>
      </main>

      <ExercisePickerModal
        open={!!picker}
        title={picker?.slotKey ? 'Trocar exercício' : 'Adicionar exercício'}
        onClose={() => setPicker(null)}
        onPick={(ex) => onPick(ex.id)}
      />

      <WeekToolsModal
        open={weekMenu}
        onClose={() => setWeekMenu(false)}
        program={program}
        weekIndex={wi}
        update={update}
        onDeleted={() => setWeekIdx(Math.max(0, wi - 1))}
      />

      <ProgramMetaModal open={showMeta} onClose={() => setShowMeta(false)} program={program} update={update} unit={settings.unit} />
    </>
  );
}

// ---------------------------------------------------------------- day

function DayCard(props: {
  day: ProgramDay;
  isFirst: boolean;
  isLast: boolean;
  settings: Settings;
  exName: (id: string) => string;
  onRename: (name: string) => void;
  onMove: (dir: -1 | 1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onAddExercise: () => void;
  onSwapExercise: (slotKey: string) => void;
  editDay: (op: DayOp) => void;
  editSlot: (slotKey: string, fn: (s: ProgramExercise) => ProgramExercise) => void;
}) {
  const { day, editDay } = props;
  const [collapsed, setCollapsed] = useState(false);
  const [menu, setMenu] = useState(false);
  const totalSets = day.exercises.reduce((n, e) => n + e.sets.filter((s) => s.type !== 'warmup').length, 0);

  const moveSlot = (slotKey: string, dir: -1 | 1) =>
    editDay((d) => {
      const i = d.exercises.findIndex((e) => e.slotKey === slotKey);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= d.exercises.length) return d;
      const exercises = [...d.exercises];
      [exercises[i], exercises[j]] = [exercises[j], exercises[i]];
      return { ...d, exercises };
    });

  return (
    <section className="rounded-2xl border border-line/60 bg-surface">
      <div className="flex items-center gap-1 px-3 py-2">
        <IconButton label={collapsed ? 'Expandir' : 'Recolher'} onClick={() => setCollapsed((v) => !v)}>
          <ChevronDown size={20} className={cx('transition', collapsed && '-rotate-90')} />
        </IconButton>
        <input
          value={day.name}
          onChange={(e) => props.onRename(e.target.value)}
          className="min-w-0 flex-1 rounded-lg bg-transparent px-1 py-1 text-base font-bold outline-none focus:bg-bg"
          aria-label="Nome do dia"
        />
        <span className="shrink-0 text-xs text-muted">
          {day.exercises.length} ex · {totalSets} séries
        </span>
        <IconButton label="Ações do dia" onClick={() => setMenu(true)}>
          <MoreHorizontal size={20} />
        </IconButton>
      </div>

      {!collapsed && (
        <div className="space-y-2 px-3 pb-3">
          {day.exercises.map((slot, i) => {
            const prev = day.exercises[i - 1];
            const next = day.exercises[i + 1];
            const g = slot.supersetGroup;
            const joinedPrev = !!g && prev?.supersetGroup === g;
            const joinedNext = !!g && next?.supersetGroup === g;
            return (
              <SlotCard
                key={slot.id}
                slot={slot}
                index={i}
                count={day.exercises.length}
                joinedPrev={joinedPrev}
                joinedNext={joinedNext}
                settings={props.settings}
                name={props.exName(slot.exerciseId)}
                onSwap={() => props.onSwapExercise(slot.slotKey)}
                onMove={(dir) => moveSlot(slot.slotKey, dir)}
                onDelete={() => editDay((d) => ({ ...d, exercises: d.exercises.filter((e) => e.slotKey !== slot.slotKey) }))}
                onChange={(fn) => props.editSlot(slot.slotKey, fn)}
              />
            );
          })}
          <Button variant="ghost" className="w-full border border-dashed border-line" onClick={props.onAddExercise}>
            <Plus size={18} /> Adicionar exercício
          </Button>
        </div>
      )}

      <Modal open={menu} onClose={() => setMenu(false)} title={day.name}>
        <div className="grid gap-2">
          <p className="text-xs text-muted">As ações do dia valem para todas as semanas.</p>
          <Button className="justify-start" disabled={props.isFirst} onClick={() => (props.onMove(-1), setMenu(false))}>
            <ArrowUp size={18} /> Mover para cima
          </Button>
          <Button className="justify-start" disabled={props.isLast} onClick={() => (props.onMove(1), setMenu(false))}>
            <ArrowDown size={18} /> Mover para baixo
          </Button>
          <Button className="justify-start" onClick={() => (props.onDuplicate(), setMenu(false))}>
            <CopyPlus size={18} /> Duplicar dia
          </Button>
          <Button variant="danger" className="justify-start" onClick={() => (setMenu(false), props.onDelete())}>
            <Trash2 size={18} /> Excluir dia
          </Button>
        </div>
      </Modal>
    </section>
  );
}

// ---------------------------------------------------------------- exercise slot

const RPE_OPTIONS = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
const SET_TYPES: SetType[] = ['working', 'warmup', 'drop', 'amrap'];

function SlotCard(props: {
  slot: ProgramExercise;
  index: number;
  count: number;
  joinedPrev: boolean;
  joinedNext: boolean;
  settings: Settings;
  name: string;
  onSwap: () => void;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
  onChange: (fn: (s: ProgramExercise) => ProgramExercise) => void;
}) {
  const { slot, settings, onChange } = props;
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState(false);
  const g = slot.supersetGroup;
  const rir = settings.intensityDisplay === 'rir';

  const setSet = (i: number, patch: Partial<SetPrescription>) =>
    onChange((s) => ({ ...s, sets: s.sets.map((x, k) => (k === i ? { ...x, ...patch } : x)) }));

  const addSet = () =>
    onChange((s) => {
      const last = [...s.sets].reverse().find((x) => x.type !== 'warmup') ?? s.sets[s.sets.length - 1];
      return { ...s, sets: [...s.sets, newSet(last?.type ?? 'working', last)] };
    });

  const cycleType = (i: number) =>
    setSet(i, { type: SET_TYPES[(SET_TYPES.indexOf(slot.sets[i].type) + 1) % SET_TYPES.length] });

  return (
    <div
      className={cx(
        'rounded-xl border border-line/60 bg-bg',
        g && `border-l-4 ${SUPERSET_COLORS[g]}`,
        props.joinedPrev && '-mt-1 rounded-t-none border-t-0',
        props.joinedNext && 'rounded-b-none',
      )}
    >
      <div className="flex items-center gap-2 px-3 py-2.5">
        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpen((v) => !v)}>
          <div className="flex items-center gap-2">
            {g && <span className={cx('text-xs font-black', SUPERSET_TEXT[g])}>{g}{props.index + 1}</span>}
            <span className="truncate font-semibold">{props.name}</span>
          </div>
          <div className="text-xs text-muted">
            {summarizeSets(slot.sets)}
            {slot.restSec != null && ` · ${slot.restSec}s descanso`}
          </div>
        </button>
        <IconButton label={open ? 'Recolher' : 'Editar séries'} onClick={() => setOpen((v) => !v)}>
          <ChevronDown size={18} className={cx('transition', open && 'rotate-180')} />
        </IconButton>
      </div>

      {open && (
        <div className="space-y-3 border-t border-line/50 px-3 pb-3 pt-2">
          {/* Sets table */}
          <div className="grid grid-cols-[2.25rem_1fr_1fr_1.2fr_1fr_2rem] items-center gap-1.5 text-center text-[11px] font-semibold uppercase tracking-wide text-muted">
            <span>Série</span>
            <span>Min</span>
            <span>Max</span>
            <span>{rir ? 'RIR' : 'RPE'}</span>
            <span>%1RM</span>
            <span />
          </div>
          {(() => {
            let workingNo = 0;
            return slot.sets.map((s, i) => {
              if (s.type !== 'warmup') workingNo++;
              return (
                <div key={s.id} className="grid grid-cols-[2.25rem_1fr_1fr_1.2fr_1fr_2rem] items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => cycleType(i)}
                    title={`${SET_TYPE_LABEL[s.type]} (toque para mudar)`}
                    className={cx(
                      'h-10 rounded-lg text-sm font-bold',
                      s.type === 'warmup' && 'bg-amber-500/15 text-amber-400',
                      s.type === 'working' && 'bg-surface-2 text-zinc-100',
                      s.type === 'drop' && 'bg-fuchsia-500/15 text-fuchsia-400',
                      s.type === 'amrap' && 'bg-sky-500/15 text-sky-400',
                    )}
                  >
                    {s.type === 'warmup' ? 'Aq' : `${workingNo}${SET_TYPE_SHORT[s.type]}`}
                  </button>
                  <NumberInput value={s.repMin} min={1} onValue={(v) => setSet(i, { repMin: v ?? 1, repMax: Math.max(v ?? 1, s.repMax) })} aria-label="Reps mínimas" />
                  <NumberInput value={s.repMax} min={1} onValue={(v) => setSet(i, { repMax: v ?? s.repMin })} aria-label="Reps máximas" />
                  <select
                    value={s.targetRpe ?? ''}
                    onChange={(e) => setSet(i, { targetRpe: e.target.value === '' ? undefined : Number(e.target.value) })}
                    className="h-10 w-full rounded-lg border border-line bg-bg px-1 text-center text-[15px] outline-none focus:border-accent"
                    aria-label={rir ? 'RIR alvo' : 'RPE alvo'}
                  >
                    <option value="">—</option>
                    {RPE_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {rir ? `${10 - r}` : r}
                      </option>
                    ))}
                  </select>
                  <NumberInput value={s.percent1RM} min={0} max={110} placeholder="—" onValue={(v) => setSet(i, { percent1RM: v })} aria-label="Percentual do 1RM" />
                  <IconButton
                    label="Remover série"
                    className="h-8 w-8"
                    disabled={slot.sets.length <= 1}
                    onClick={() => onChange((x) => ({ ...x, sets: x.sets.filter((_, k) => k !== i) }))}
                  >
                    <X size={16} />
                  </IconButton>
                </div>
              );
            });
          })()}
          <div className="flex gap-2">
            <Button size="sm" className="flex-1" onClick={addSet}>
              <Plus size={16} /> Série
            </Button>
            <Button size="sm" onClick={() => setOptions((v) => !v)} className={cx(options && 'bg-zinc-600')}>
              <Settings2 size={16} /> Opções
            </Button>
          </div>
          <p className="text-[11px] text-zinc-500">Toque no número da série para alternar Válida → Aquecimento → Drop → AMRAP.</p>

          {options && <SlotOptions slot={slot} settings={settings} onChange={onChange} />}

          <div className="flex items-center gap-1 border-t border-line/50 pt-2">
            <Button size="sm" variant="ghost" onClick={props.onSwap}>
              <Repeat size={16} /> Trocar
            </Button>
            <div className="flex-1" />
            <IconButton label="Mover para cima" disabled={props.index === 0} onClick={() => props.onMove(-1)}>
              <ArrowUp size={18} />
            </IconButton>
            <IconButton label="Mover para baixo" disabled={props.index === props.count - 1} onClick={() => props.onMove(1)}>
              <ArrowDown size={18} />
            </IconButton>
            <IconButton label="Remover exercício" onClick={props.onDelete} className="text-danger">
              <Trash2 size={18} />
            </IconButton>
          </div>
        </div>
      )}
    </div>
  );
}

function SlotOptions({
  slot,
  settings,
  onChange,
}: {
  slot: ProgramExercise;
  settings: Settings;
  onChange: (fn: (s: ProgramExercise) => ProgramExercise) => void;
}) {
  const set = (patch: Partial<ProgramExercise>) => onChange((s) => ({ ...s, ...patch }));
  return (
    <div className="space-y-3 rounded-xl bg-surface p-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Bi-set / superset">
          <Select value={slot.supersetGroup ?? ''} onChange={(e) => set({ supersetGroup: e.target.value || undefined })}>
            <option value="">Nenhum</option>
            {SUPERSET_LABELS.map((l) => (
              <option key={l} value={l}>
                Grupo {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Descanso (seg)">
          <NumberInput value={slot.restSec} min={0} step={15} placeholder={`${settings.defaultRestSec}`} onValue={(v) => set({ restSec: v })} className="h-11" />
        </Field>
      </div>
      <Field label="Modelo de aquecimento">
        <Select value={slot.warmupTemplateId ?? ''} onChange={(e) => set({ warmupTemplateId: e.target.value || undefined })}>
          <option value="">Nenhum</option>
          {settings.warmupTemplates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} ({t.steps.map((s) => `${s.percent}%`).join(' / ')})
            </option>
          ))}
        </Select>
      </Field>
      <ProgressionField
        label="Progressão"
        value={slot.progression}
        allowInherit
        unit={settings.unit}
        onChange={(progression) => set({ progression })}
      />
      <Field label="Notas">
        <Input value={slot.notes ?? ''} onChange={(e) => set({ notes: e.target.value || undefined })} placeholder="Cadência, dicas, ajustes…" />
      </Field>
      <p className="flex items-center gap-1 text-[11px] text-zinc-500">
        <Link2 size={12} /> Dê o mesmo grupo a exercícios seguidos para fazê-los em superset.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- progression rule editor

function ProgressionField({
  label,
  value,
  onChange,
  allowInherit,
  unit,
}: {
  label: string;
  value: ProgressionRule | undefined;
  onChange: (v: ProgressionRule | undefined) => void;
  allowInherit?: boolean;
  unit: string;
}) {
  const type = value?.type ?? (allowInherit ? 'inherit' : 'none');
  const change = (t: string) => {
    if (t === 'inherit') return onChange(undefined);
    if (t === 'none') return onChange({ type: 'none' });
    if (t === 'double') return onChange({ type: 'double', weightIncrement: unit === 'kg' ? 2.5 : 5 });
    if (t === 'linear') return onChange({ type: 'linear', weightIncrement: unit === 'kg' ? 2.5 : 5 });
    if (t === 'rpe') return onChange({ type: 'rpe', percentPerRpe: 3 });
  };
  return (
    <div className="space-y-2">
      <Field label={label}>
        <Select value={type} onChange={(e) => change(e.target.value)}>
          {allowInherit && <option value="inherit">Padrão do programa</option>}
          <option value="double">Progressão dupla (reps → carga)</option>
          <option value="rpe">Autorregulação por RPE</option>
          <option value="linear">Linear (mais carga a cada sessão)</option>
          <option value="none">Nenhuma</option>
        </Select>
      </Field>
      {(value?.type === 'double' || value?.type === 'linear') && (
        <Field label={`Incremento de carga (${unit})`} hint={value.type === 'double' ? 'Somado quando todas as séries válidas batem o topo da faixa de reps.' : 'Somado após cada sessão bem-sucedida.'}>
          <NumberInput value={value.weightIncrement} step={0.5} min={0} onValue={(v) => onChange({ ...value, weightIncrement: v ?? 0 })} className="h-11" />
        </Field>
      )}
      {value?.type === 'rpe' && (
        <Field label="Ajuste de carga por ponto de RPE (%)" hint="Ex.: alvo @8, registrado @9 → próxima sessão −3%.">
          <NumberInput value={value.percentPerRpe} step={0.5} min={0} onValue={(v) => onChange({ ...value, percentPerRpe: v ?? 0 })} className="h-11" />
        </Field>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- modals

function WeekToolsModal({
  open,
  onClose,
  program,
  weekIndex,
  update,
  onDeleted,
}: {
  open: boolean;
  onClose: () => void;
  program: Program;
  weekIndex: number;
  update: (fn: (p: Program) => Program) => void;
  onDeleted: () => void;
}) {
  const [step, setStep] = useState<number | undefined>(0.5);
  const week = program.weeks[weekIndex];
  const later = program.weeks.length - 1 - weekIndex;
  const run = (fn: (p: Program) => Program) => {
    update(fn);
    onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title={`Ferramentas da semana ${weekIndex + 1}`}>
      <div className="space-y-4">
        <Field label="Nome da semana">
          <Input
            value={week?.name ?? ''}
            placeholder={`S${weekIndex + 1}`}
            onChange={(e) =>
              update((p) => ({ ...p, weeks: p.weeks.map((w, i) => (i === weekIndex ? { ...w, name: e.target.value || undefined } : w)) }))
            }
          />
        </Field>
        <div className="grid gap-2">
          <Button className="justify-start" disabled={!later} onClick={() => run((p) => copyWeekForward(p, weekIndex))}>
            <CopyPlus size={18} /> Copiar esta semana para a{later === 1 ? '' : 's'} {later} semana{later === 1 ? '' : 's'} seguinte{later === 1 ? '' : 's'}
          </Button>
          <Card className="space-y-2 bg-bg p-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <TrendingUp size={18} /> Rampa de RPE (redução de RIR)
            </div>
            <p className="text-xs text-muted">
              Copia esta semana para as seguintes e sobe o RPE alvo de cada série válida a cada semana (deloads não mudam). Ex.: @7 →
              7,5 → 8 → 8,5.
            </p>
            <div className="flex gap-2">
              <NumberInput value={step} onValue={setStep} step={0.5} min={0} max={2} className="h-11 w-24" aria-label="Aumento de RPE por semana" />
              <Button className="flex-1" disabled={!later} onClick={() => run((p) => applyRpeRamp(p, weekIndex, step ?? 0.5))}>
                Aplicar +{String(step ?? 0.5).replace('.', ',')} RPE/semana
              </Button>
            </div>
          </Card>
          {week?.isDeload ? (
            <Button
              className="justify-start"
              onClick={() => run((p) => ({ ...p, weeks: p.weeks.map((w, i) => (i === weekIndex ? { ...w, isDeload: false } : w)) }))}
            >
              <Dumbbell size={18} /> Desmarcar deload
            </Button>
          ) : (
            <Button className="justify-start" onClick={() => run((p) => makeDeload(p, weekIndex))}>
              <Dumbbell size={18} /> Tornar deload (½ séries, RPE −2)
            </Button>
          )}
          <Button
            variant="danger"
            className="justify-start"
            disabled={program.weeks.length <= 1}
            onClick={() => {
              if (!confirm(`Excluir a semana ${weekIndex + 1}?`)) return;
              update((p) => removeWeek(p, weekIndex));
              onDeleted();
              onClose();
            }}
          >
            <Trash2 size={18} /> Excluir semana
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function ProgramMetaModal({
  open,
  onClose,
  program,
  update,
  unit,
}: {
  open: boolean;
  onClose: () => void;
  program: Program;
  update: (fn: (p: Program) => Program) => void;
  unit: string;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Configurações do programa"
      footer={
        <Button variant="primary" className="flex-1" onClick={onClose}>
          <Check size={18} /> Pronto
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="Nome">
          <Input value={program.name} onChange={(e) => update((p) => ({ ...p, name: e.target.value }))} />
        </Field>
        <Field label="Descrição / objetivos">
          <textarea
            value={program.description ?? ''}
            onChange={(e) => update((p) => ({ ...p, description: e.target.value || undefined }))}
            rows={3}
            className="w-full rounded-xl border border-line bg-bg p-3 text-[15px] outline-none focus:border-accent"
          />
        </Field>
        <ProgressionField
          label="Regra de progressão padrão"
          value={program.progression}
          unit={unit}
          onChange={(v) => update((p) => ({ ...p, progression: v ?? { type: 'none' } }))}
        />
        <Field label="Semana atual" hint="De onde o registro de treinos vai continuar.">
          <Select
            value={program.currentWeekIndex}
            onChange={(e) => update((p) => ({ ...p, currentWeekIndex: Number(e.target.value) }))}
          >
            {program.weeks.map((w, i) => (
              <option key={w.id} value={i}>
                {w.name || `Semana ${i + 1}`}
                {w.isDeload ? ' (deload)' : ''}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}

import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, CalendarRange, CheckCircle2, Copy, Download, FileUp, MoreVertical, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useExerciseMap, useExercises } from '../components/ExerciseBrowser';
import { useSettings } from '../db/hooks';
import { buildAIInstructions, copyText, downloadText, fileSafe, programToMarkdown } from '../lib/programExport';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, EmptyState, Field, IconButton, Input, Modal, NumberInput, PageHeader, cx } from '../components/ui';
import { db } from '../db/db';
import type { Program } from '../db/types';
import { createProgram, forkProgram } from '../lib/program';

const SPLITS: Record<string, string[]> = {
  'Corpo todo ×3': ['Corpo todo A', 'Corpo todo B', 'Corpo todo C'],
  'Superior / Inferior ×4': ['Superior A', 'Inferior A', 'Superior B', 'Inferior B'],
  'Empurrar / Puxar / Pernas ×3': ['Empurrar', 'Puxar', 'Pernas'],
  'PPL ×6': ['Empurrar A', 'Puxar A', 'Pernas A', 'Empurrar B', 'Puxar B', 'Pernas B'],
  'Tronco / Membros ×4': ['Tronco A', 'Membros A', 'Tronco B', 'Membros B'],
  'Personalizado (1 dia)': ['Dia 1'],
};

export async function setActiveProgram(id: string) {
  await db.transaction('rw', db.programs, async () => {
    const active = await db.programs.where('status').equals('active').toArray();
    await Promise.all(active.filter((p) => p.id !== id).map((p) => db.programs.update(p.id, { status: 'draft' })));
    const p = await db.programs.get(id);
    await db.programs.update(id, { status: 'active', startedAt: p?.startedAt ?? Date.now(), updatedAt: Date.now() });
  });
}

export default function ProgramsPage() {
  const programs = useLiveQuery(() => db.programs.orderBy('updatedAt').reverse().toArray(), []);
  const [creating, setCreating] = useState(false);
  const [menuFor, setMenuFor] = useState<Program | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const navigate = useNavigate();
  const exMap = useExerciseMap();
  const library = useExercises();
  const settings = useSettings();

  const visible = (programs ?? []).filter((p) => showArchived || p.status !== 'archived');
  const archivedCount = (programs ?? []).filter((p) => p.status === 'archived').length;

  const fork = async (p: Program) => {
    const f = forkProgram(p);
    await db.programs.add(f);
    setMenuFor(null);
    navigate(`/programs/${f.id}`);
  };

  return (
    <>
      <PageHeader
        title="Programas"
        right={
          <>
            <Button size="sm" onClick={() => navigate('/programs/import')}>
              <FileUp size={16} /> Importar
            </Button>
            <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
              <Plus size={16} /> Novo
            </Button>
          </>
        }
      />
      <main className="mx-auto max-w-2xl space-y-3 px-4 py-4">
        {programs && visible.length === 0 && (
          <EmptyState
            icon={<CalendarRange size={48} />}
            title="Nenhum programa ainda"
            body="Monte um mesociclo de várias semanas com sua divisão, faixas de reps e RPE alvo."
            action={
              <div className="flex flex-col gap-2">
                <Button variant="primary" onClick={() => setCreating(true)}>
                  <Plus size={18} /> Criar programa
                </Button>
                <Button onClick={() => navigate('/programs/import')}>
                  <Sparkles size={18} /> Importar de um chat de IA
                </Button>
              </div>
            }
          />
        )}
        {visible.map((p) => {
          const days = p.weeks[0]?.days.length ?? 0;
          const exCount = p.weeks[0]?.days.reduce((n, d) => n + d.exercises.length, 0) ?? 0;
          return (
            <Card key={p.id} className={cx('flex items-start gap-3', p.status === 'archived' && 'opacity-60')}>
              <Link to={`/programs/${p.id}`} className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-base font-bold">{p.name}</h2>
                  {p.status === 'active' && (
                    <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold uppercase text-accent-ink">Ativo</span>
                  )}
                  {p.status === 'archived' && (
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-bold uppercase text-muted">Arquivado</span>
                  )}
                </div>
                <p className="mt-0.5 text-sm text-muted">
                  {p.weeks.length} semanas · {days} dias/sem · {exCount} exercícios
                  {p.status === 'active' && ` · na semana ${p.currentWeekIndex + 1}`}
                </p>
                {p.description && <p className="mt-1 line-clamp-2 text-sm text-zinc-400">{p.description}</p>}
              </Link>
              <IconButton label="Ações do programa" onClick={() => setMenuFor(p)}>
                <MoreVertical size={20} />
              </IconButton>
            </Card>
          );
        })}
        {archivedCount > 0 && (
          <button type="button" className="w-full py-2 text-sm text-muted" onClick={() => setShowArchived((v) => !v)}>
            {showArchived ? 'Esconder' : 'Mostrar'} {archivedCount} arquivado(s)
          </button>
        )}
      </main>

      <NewProgramModal open={creating} onClose={() => setCreating(false)} onCreated={(id) => navigate(`/programs/${id}`)} />

      <Modal open={!!menuFor} onClose={() => setMenuFor(null)} title={menuFor?.name ?? ''}>
        {menuFor && (
          <div className="grid gap-2">
            {menuFor.status !== 'active' && (
              <Button
                className="justify-start"
                onClick={async () => {
                  await setActiveProgram(menuFor.id);
                  setMenuFor(null);
                }}
              >
                <CheckCircle2 size={18} /> Tornar programa ativo
              </Button>
            )}
            <Button className="justify-start" onClick={() => fork(menuFor)}>
              <Copy size={18} /> Duplicar para o próximo bloco
            </Button>
            <Button
              className="justify-start"
              onClick={() => {
                downloadText(`${fileSafe(menuFor.name)}.md`, programToMarkdown(menuFor, exMap));
                setMenuFor(null);
              }}
            >
              <Download size={18} /> Exportar como arquivo (.md)
            </Button>
            <Button
              className="justify-start"
              onClick={async () => {
                const ok = await copyText(buildAIInstructions(library ?? [], settings.unit, { current: programToMarkdown(menuFor, exMap) }));
                setMenuFor(null);
                if (ok) alert('Copiado! Cole num chat de IA, descreva as mudanças que quer e depois importe a resposta.');
              }}
            >
              <Sparkles size={18} /> Copiar para uma IA editar
            </Button>
            <Button
              className="justify-start"
              onClick={async () => {
                await db.programs.update(menuFor.id, { status: menuFor.status === 'archived' ? 'draft' : 'archived' });
                setMenuFor(null);
              }}
            >
              <Archive size={18} /> {menuFor.status === 'archived' ? 'Desarquivar' : 'Arquivar'}
            </Button>
            <Button
              variant="danger"
              className="justify-start"
              onClick={async () => {
                if (!confirm(`Excluir "${menuFor.name}"? Os treinos registrados continuam.`)) return;
                await db.programs.delete(menuFor.id);
                setMenuFor(null);
              }}
            >
              <Trash2 size={18} /> Excluir
            </Button>
          </div>
        )}
      </Modal>
    </>
  );
}

function NewProgramModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  const [weeks, setWeeks] = useState<number | undefined>(5);
  const [split, setSplit] = useState('Superior / Inferior ×4');

  const create = async () => {
    const p = createProgram(name.trim() || 'Novo programa', Math.max(1, Math.min(16, weeks ?? 4)), SPLITS[split]);
    await db.programs.add(p);
    onClose();
    setName('');
    onCreated(p.id);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Novo programa"
      footer={
        <>
          <Button className="flex-1" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" className="flex-1" onClick={create}>
            Criar
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Nome">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Bloco de hipertrofia 1" autoFocus />
        </Field>
        <Field label="Semanas" hint="Incluindo a semana de deload, se houver. Dá para adicionar/remover semanas depois.">
          <NumberInput value={weeks} onValue={setWeeks} min={1} max={16} className="h-11" />
        </Field>
        <Field group label="Modelo de divisão">
          <div className="grid grid-cols-2 gap-2">
            {Object.keys(SPLITS).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSplit(s)}
                className={cx(
                  'rounded-xl border p-3 text-left text-sm font-medium',
                  split === s ? 'border-accent bg-accent/10 text-accent' : 'border-line text-zinc-300',
                )}
              >
                {s}
              </button>
            ))}
          </div>
        </Field>
      </div>
    </Modal>
  );
}

import { AlertTriangle, ArrowLeft, Bot, Check, ClipboardCopy, FileSpreadsheet, FileUp, Info, Loader2, Plus, Search, Share2, Sparkles, Wand2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { aiErrorMessage, extractProgram, MAX_SOURCE_CHARS, spreadsheetToText } from '../lib/ai';
import { ExercisePickerModal, useExercises } from '../components/ExerciseBrowser';
import { Button, Card, Field, Input, Modal, PageHeader, cx } from '../components/ui';
import { db } from '../db/db';
import { useSettings } from '../db/hooks';
import type { Exercise } from '../db/types';
import { draftExercise, matchExercise, type MatchStatus } from '../lib/exerciseMatch';
import { uid } from '../lib/id';
import { MUSCLE_LABEL } from '../lib/labels';
import { summarizeSets } from '../lib/program';
import { buildAIInstructions, copyText } from '../lib/programExport';
import { buildProgram, parseProgramText, ProgramFormatError, referencedExercises, type ProgramFile } from '../lib/programFormat';

type Resolution = { kind: 'existing'; id: string; status: MatchStatus } | { kind: 'new' };

interface Row {
  name: string;
  fileId?: string;
  resolution: Resolution;
  /** Original automatic match, so the user can go back to it. */
  suggestedId?: string;
  suggestedStatus: MatchStatus;
}

export default function ImportProgramPage() {
  const navigate = useNavigate();
  const library = useExercises();
  const settings = useSettings();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [file, setFile] = useState<ProgramFile | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [name, setName] = useState('');
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notes, setNotes] = useState<string[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const sheetInput = useRef<HTMLInputElement>(null);
  const [prepared, setPrepared] = useState<string | null>(null);
  const [preparedCopied, setPreparedCopied] = useState(false);
  const hasKey = !!settings.ai.apiKey;

  const instructions = useMemo(() => (library ? buildAIInstructions(library, settings.unit) : ''), [library, settings.unit]);

  /** Show the review screen for a parsed program. */
  const review = (f: ProgramFile, aiNotes: string[] = []) => {
    if (!library) return;
    setRows(
        referencedExercises(f).map(({ name: n, id }) => {
          const m = matchExercise(n, library, id);
          return {
            name: n,
            fileId: id,
            suggestedId: m.exerciseId,
            suggestedStatus: m.status,
            resolution: m.exerciseId ? { kind: 'existing', id: m.exerciseId, status: m.status } : { kind: 'new' },
          };
        }),
      );
    setName(f.name);
    setNotes(aiNotes);
    setFile(f);
    window.scrollTo({ top: 0 });
  };

  const read = (raw: string) => {
    setError('');
    if (!library) return;
    try {
      review(parseProgramText(raw));
    } catch (e) {
      setError(e instanceof ProgramFormatError ? e.message : `Couldn't read that: ${(e as Error).message}`);
    }
  };

  /** Let Claude read text the direct reader can't (spreadsheets, coach notes...). */
  const readWithAI = async (source: string) => {
    if (!library || aiBusy) return;
    setError('');
    if (source.length > MAX_SOURCE_CHARS) {
      setError(`That's too much text for one import (${Math.round(source.length / 1000)}k characters). Try one sheet or a few weeks at a time.`);
      return;
    }
    setAiBusy(true);
    try {
      const { file: f, notes: n } = await extractProgram(settings.ai, { source, library, unit: settings.unit });
      review(f, n);
    } catch (e) {
      setError(await aiErrorMessage(e));
    } finally {
      setAiBusy(false);
    }
  };

  const onSpreadsheet = async (f: File) => {
    if (sheetInput.current) sheetInput.current.value = '';
    setError('');
    try {
      const t = await spreadsheetToText(f);
      if (!t.trim()) return setError('That file looks empty.');
      setText(t);
      // A LiftLog-format file can be read directly, no AI needed.
      try {
        return review(parseProgramText(t));
      } catch {
        /* not our format */
      }
      if (hasKey) return readWithAI(t);
      // No key: hand it to a free AI chat together with the format instructions.
      if (library) setPrepared(buildAIInstructions(library, settings.unit, { source: t }));
    } catch (e) {
      setError(await aiErrorMessage(e));
    }
  };


  const onFile = async (f: File) => {
    const t = await f.text();
    setText(t);
    read(t);
    if (fileInput.current) fileInput.current.value = '';
  };

  const copyInstructions = async () => {
    if (await copyText(instructions)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const share = async () => {
    try {
      await navigator.share({ title: 'LiftLog program request', text: instructions });
    } catch {
      /* cancelled */
    }
  };

  // ---------------------------------------------------------------- review step

  if (file && library) {
    return (
      <Review
        file={file}
        notes={notes}
        rows={rows}
        setRows={setRows}
        name={name}
        setName={setName}
        library={library}
        unit={settings.unit}
        saving={saving}
        onBack={() => setFile(null)}
        onSave={async () => {
          setSaving(true);
          try {
            const id = await saveImport(file, rows, name, settings.unit);
            navigate(`/programs/${id}`, { replace: true });
          } finally {
            setSaving(false);
          }
        }}
      />
    );
  }

  // ---------------------------------------------------------------- input step

  return (
    <>
      <PageHeader
        left={
          <Link to="/programs" className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-lg hover:bg-surface-2" aria-label="Back">
            <ArrowLeft size={20} />
          </Link>
        }
        title="Import program"
      />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        <Card className="space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles size={20} className="text-accent" />
            <h2 className="text-base font-bold">Get a program from an AI chat</h2>
          </div>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-zinc-300">
            <li>Copy the instructions below.</li>
            <li>
              Paste them into any AI chat (Claude, ChatGPT…) and fill in the <b>About me</b> part: goals, days per week, equipment.
            </li>
            <li>When it replies, copy the whole answer (or download it as a file) and bring it back here.</li>
          </ol>
          <div className="flex gap-2">
            <Button variant="primary" className="flex-1" onClick={copyInstructions} disabled={!instructions}>
              {copied ? <Check size={18} /> : <ClipboardCopy size={18} />} {copied ? 'Copied!' : 'Copy instructions'}
            </Button>
            {'share' in navigator && (
              <Button onClick={share} disabled={!instructions} aria-label="Share instructions">
                <Share2 size={18} /> Share
              </Button>
            )}
          </div>
          <p className="text-xs text-zinc-500">
            No API key needed. The instructions include the import format and your exercise library, so the AI uses names LiftLog
            recognises.
          </p>
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center gap-2">
            <Wand2 size={20} className="text-accent" />
            <h2 className="text-base font-bold">Import the answer</h2>
          </div>
          <Button className="w-full" onClick={() => fileInput.current?.click()}>
            <FileUp size={18} /> Upload file (.md, .txt, .json)
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept=".md,.markdown,.txt,.json,text/markdown,text/plain,application/json"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
          />
          <div className="flex items-center gap-3 text-xs text-zinc-500">
            <div className="h-px flex-1 bg-line" /> or paste <div className="h-px flex-1 bg-line" />
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            placeholder="Paste the AI's whole reply here…"
            className="w-full rounded-xl border border-line bg-bg p-3 font-mono text-[13px] outline-none focus:border-accent"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
          />
          <Button variant="primary" className="w-full" disabled={!text.trim() || !library} onClick={() => read(text)}>
            Read program
          </Button>
          {error && (
            <div className="flex gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
              <AlertTriangle size={18} className="mt-0.5 shrink-0" />
              <div className="whitespace-pre-wrap">
                {error}
                {hasKey && text.trim() ? (
                  <Button size="sm" className="mt-2" disabled={aiBusy} onClick={() => readWithAI(text)}>
                    <Bot size={16} /> Let the AI read it instead
                  </Button>
                ) : (
                  <p className="mt-2 text-xs text-red-300/70">Tip: paste this error back into the AI chat and ask it to fix the program.</p>
                )}
              </div>
            </div>
          )}
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet size={20} className="text-accent" />
            <h2 className="text-base font-bold">Spreadsheet or other format</h2>
          </div>
          <p className="text-sm text-zinc-300">
            Got a program in Excel/Google Sheets, a coach's PDF copied as text, or your own notes? The AI reads it and converts it.
            You review everything before saving.
          </p>
          <Button className="w-full" disabled={aiBusy} onClick={() => sheetInput.current?.click()}>
            <FileSpreadsheet size={18} /> Upload spreadsheet (.xlsx, .csv)
          </Button>
          {hasKey ? (
            <>
              <Button className="w-full" disabled={aiBusy || !text.trim()} onClick={() => readWithAI(text)}>
                <Bot size={18} /> Let the AI read the pasted text
              </Button>
              {aiBusy && (
                <p className="flex items-center gap-2 text-sm text-accent">
                  <Loader2 size={16} className="animate-spin" /> Reading your program… this can take up to a minute.
                </p>
              )}
              <p className="text-xs text-zinc-500">Uses your Anthropic API key, usually a few cents per import.</p>
            </>
          ) : (
            <p className="text-xs text-zinc-500">
              LiftLog turns the sheet into text and prepares a message for a free AI chat, which sends back a file you import above.
              (Optional: with an API key in Settings, LiftLog can read it directly.)
            </p>
          )}
          <p className="text-xs text-zinc-500">Google Sheets: File → Download → .xlsx or .csv.</p>
          <input
            ref={sheetInput}
            type="file"
            accept=".xlsx,.csv,.tsv,.txt,.md,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && onSpreadsheet(e.target.files[0])}
          />
        </Card>
      </main>

      <Modal
        open={prepared !== null}
        onClose={() => {
          setPrepared(null);
          setPreparedCopied(false);
        }}
        title="Ready for an AI chat"
      >
        <div className="space-y-3">
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-zinc-300">
            <li>Copy the message below (it contains your spreadsheet and the format instructions).</li>
            <li>Paste it into any AI chat (Claude, ChatGPT…).</li>
            <li>Copy its reply and paste it into <b>Import the answer</b>.</li>
          </ol>
          <div className="flex gap-2">
            <Button
              variant="primary"
              className="flex-1"
              onClick={async () => {
                if (prepared && (await copyText(prepared))) setPreparedCopied(true);
              }}
            >
              {preparedCopied ? <Check size={18} /> : <ClipboardCopy size={18} />} {preparedCopied ? 'Copied!' : 'Copy message'}
            </Button>
            {'share' in navigator && (
              <Button onClick={() => prepared && navigator.share({ text: prepared }).catch(() => {})}>
                <Share2 size={18} /> Share
              </Button>
            )}
          </div>
          <textarea readOnly value={prepared ?? ''} rows={8} className="w-full rounded-xl border border-line bg-bg p-3 font-mono text-[11px] text-zinc-400" />
        </div>
      </Modal>
    </>
  );
}

// ---------------------------------------------------------------- saving

async function saveImport(file: ProgramFile, rows: Row[], name: string, unit: 'kg' | 'lb'): Promise<string> {
  const ids = new Map<string, string>();
  const now = Date.now();
  const created: Exercise[] = [];
  for (const r of rows) {
    if (r.resolution.kind === 'existing') {
      ids.set(r.name.toLowerCase(), r.resolution.id);
      continue;
    }
    const hint = file.newExercises?.find((n) => n.name.trim().toLowerCase() === r.name.toLowerCase());
    const ex: Exercise = { ...draftExercise(r.name, hint), id: `custom_${uid()}`, createdAt: now, updatedAt: now };
    created.push(ex);
    ids.set(r.name.toLowerCase(), ex.id);
  }
  const { program } = buildProgram(file, (n) => ids.get(n.trim().toLowerCase())!, unit);
  program.name = name.trim() || file.name;
  await db.transaction('rw', db.exercises, db.programs, async () => {
    if (created.length) await db.exercises.bulkAdd(created);
    await db.programs.add(program);
  });
  return program.id;
}

// ---------------------------------------------------------------- review screen

const STATUS_UI: Record<string, { label: string; cls: string }> = {
  exact: { label: 'Match', cls: 'bg-accent/15 text-accent' },
  alias: { label: 'Match', cls: 'bg-accent/15 text-accent' },
  fuzzy: { label: 'Check', cls: 'bg-amber-500/15 text-amber-400' },
  picked: { label: 'Chosen', cls: 'bg-sky-500/15 text-sky-400' },
  new: { label: 'New', cls: 'bg-fuchsia-500/15 text-fuchsia-400' },
};

function rowState(r: Row): keyof typeof STATUS_UI {
  if (r.resolution.kind === 'new') return 'new';
  if (r.resolution.id !== r.suggestedId) return 'picked';
  return r.resolution.status === 'fuzzy' ? 'fuzzy' : r.resolution.status === 'alias' ? 'alias' : 'exact';
}

function Review(props: {
  file: ProgramFile;
  notes: string[];
  rows: Row[];
  setRows: (r: Row[]) => void;
  name: string;
  setName: (n: string) => void;
  library: Exercise[];
  unit: 'kg' | 'lb';
  saving: boolean;
  onBack: () => void;
  onSave: () => void;
}) {
  const { file, rows, setRows, library } = props;
  const [editing, setEditing] = useState<Row | null>(null);
  const [picking, setPicking] = useState<Row | null>(null);
  const byId = useMemo(() => new Map(library.map((e) => [e.id, e])), [library]);

  // Build a preview using the current resolutions (new exercises keep their file name).
  const preview = useMemo(() => {
    const map = new Map(rows.map((r) => [r.name.toLowerCase(), r.resolution.kind === 'existing' ? r.resolution.id : `new:${r.name}`]));
    return buildProgram(file, (n) => map.get(n.trim().toLowerCase()) ?? `new:${n}`, props.unit);
  }, [file, rows, props.unit]);
  const display = (id: string) => (id.startsWith('new:') ? id.slice(4) : (byId.get(id)?.name ?? id));

  const setResolution = (row: Row, resolution: Resolution) => setRows(rows.map((r) => (r.name === row.name ? { ...r, resolution } : r)));

  const needsLook = rows.filter((r) => ['fuzzy', 'new'].includes(rowState(r)));
  const sorted = [...rows].sort((a, b) => Number(['fuzzy', 'new'].includes(rowState(b))) - Number(['fuzzy', 'new'].includes(rowState(a))));
  const w1 = preview.program.weeks[0];
  const deloads = preview.program.weeks.map((w, i) => (w.isDeload ? i + 1 : 0)).filter(Boolean);

  return (
    <>
      <PageHeader
        left={
          <button type="button" onClick={props.onBack} className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-lg hover:bg-surface-2" aria-label="Back">
            <ArrowLeft size={20} />
          </button>
        }
        title="Review import"
        right={
          <Button variant="primary" size="sm" disabled={props.saving} onClick={props.onSave}>
            <Check size={16} /> Save
          </Button>
        }
      />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        <Card className="space-y-3">
          <Field label="Program name">
            <Input value={props.name} onChange={(e) => props.setName(e.target.value)} />
          </Field>
          {file.description && <p className="text-sm text-zinc-400">{file.description}</p>}
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-surface-2 px-2.5 py-1">{preview.program.weeks.length} weeks</span>
            <span className="rounded-full bg-surface-2 px-2.5 py-1">{w1.days.length} days/week</span>
            {deloads.length > 0 && <span className="rounded-full bg-sky-500/15 px-2.5 py-1 text-sky-300">Deload: week {deloads.join(', ')}</span>}
            {file.rpeRamp ? <span className="rounded-full bg-surface-2 px-2.5 py-1">+{file.rpeRamp} RPE/week</span> : null}
          </div>
          {props.notes.length > 0 && (
            <div className="space-y-1 rounded-xl bg-sky-500/10 p-3 text-sm text-sky-200">
              <p className="flex items-center gap-1.5 font-semibold">
                <Info size={16} /> Notes from the AI
              </p>
              <ul className="list-disc space-y-0.5 pl-5">
                {props.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </div>
          )}
          {preview.warnings.map((w) => (
            <p key={w} className="flex gap-2 text-sm text-amber-400">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" /> {w}
            </p>
          ))}
        </Card>

        <section className="space-y-2">
          <div className="flex items-baseline justify-between px-1">
            <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-300">Exercises</h2>
            <span className={cx('text-xs', needsLook.length ? 'text-amber-400' : 'text-muted')}>
              {needsLook.length ? `${needsLook.length} to check` : 'All matched'}
            </span>
          </div>
          <ul className="divide-y divide-line/50 overflow-hidden rounded-2xl border border-line/60 bg-surface">
            {sorted.map((r) => {
              const st = rowState(r);
              const target = r.resolution.kind === 'existing' ? byId.get(r.resolution.id)?.name : `Create “${r.name}”`;
              return (
                <li key={r.name}>
                  <button type="button" onClick={() => setEditing(r)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-muted">{r.name}</p>
                      <p className="truncate font-semibold">→ {target}</p>
                    </div>
                    <span className={cx('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase', STATUS_UI[st].cls)}>{STATUS_UI[st].label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="px-1 text-xs text-zinc-500">Tap an exercise to change what it's matched to.</p>
        </section>

        <section className="space-y-2">
          <h2 className="px-1 text-sm font-bold uppercase tracking-wide text-zinc-300">Week 1 preview</h2>
          {w1.days.map((d) => (
            <Card key={d.id} className="space-y-1.5">
              <h3 className="font-bold">{d.name}</h3>
              <ul className="space-y-1 text-sm">
                {d.exercises.map((e) => (
                  <li key={e.id} className="flex justify-between gap-3">
                    <span className="truncate">
                      {e.supersetGroup && <span className="mr-1 font-bold text-sky-400">{e.supersetGroup}</span>}
                      {display(e.exerciseId)}
                    </span>
                    <span className="shrink-0 text-muted">{summarizeSets(e.sets)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
          <p className="px-1 text-xs text-zinc-500">After saving, the program opens in the builder so you can adjust anything.</p>
        </section>

        <Button variant="primary" size="lg" className="w-full" disabled={props.saving} onClick={props.onSave}>
          <Check size={20} /> Save program
        </Button>
      </main>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.name ?? ''}>
        {editing && (
          <div className="grid gap-2">
            {editing.suggestedId && (
              <Button
                className="justify-start"
                onClick={() => {
                  setResolution(editing, { kind: 'existing', id: editing.suggestedId!, status: editing.suggestedStatus });
                  setEditing(null);
                }}
              >
                <Check size={18} /> Use “{byId.get(editing.suggestedId)?.name}”
              </Button>
            )}
            <Button className="justify-start" onClick={() => (setPicking(editing), setEditing(null))}>
              <Search size={18} /> Pick from my library…
            </Button>
            <Button
              className="justify-start"
              onClick={() => {
                setResolution(editing, { kind: 'new' });
                setEditing(null);
              }}
            >
              <Plus size={18} /> Create new exercise “{editing.name}”
            </Button>
            {(() => {
              const hint = file.newExercises?.find((n) => n.name.trim().toLowerCase() === editing.name.toLowerCase());
              const d = draftExercise(editing.name, hint);
              return (
                <p className="text-xs text-zinc-500">
                  New exercise would be: {d.equipment.replace('_', ' ')}, {d.mechanic}
                  {d.primaryMuscles.length ? `, ${d.primaryMuscles.map((m) => MUSCLE_LABEL[m]).join(', ')}` : ''}. You can edit it later in
                  Exercises.
                </p>
              );
            })()}
          </div>
        )}
      </Modal>

      <ExercisePickerModal
        open={!!picking}
        title={`Match “${picking?.name ?? ''}” to…`}
        onClose={() => setPicking(null)}
        onPick={(ex) => picking && setResolution(picking, { kind: 'existing', id: ex.id, status: 'exact' })}
      />
    </>
  );
}

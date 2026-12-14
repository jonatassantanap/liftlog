import { AlertTriangle, ArrowLeft, Bot, Check, ClipboardCopy, FileSpreadsheet, FileUp, Info, Loader2, Share2, Sparkles, Wand2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { aiErrorMessage, extractProgram, MAX_SOURCE_CHARS, spreadsheetToText } from '../lib/ai';
import { useExercises } from '../components/ExerciseBrowser';
import { toast } from '../components/Toast';
import { BUSY_STORAGE_MSG, withTimeout } from '../lib/timeout';
import { buildMatchRows, ExerciseMatchList, resolveRows, type MatchRow } from '../components/ExerciseMatchReview';
import { Button, Card, Field, Input, Modal, PageHeader } from '../components/ui';
import { db } from '../db/db';
import { useSettings } from '../db/hooks';
import type { Exercise } from '../db/types';
import { summarizeSets } from '../lib/program';
import { buildAIInstructions, copyText } from '../lib/programExport';
import { buildProgram, parseProgramText, ProgramFormatError, referencedExercises, type ProgramFile } from '../lib/programFormat';

type Row = MatchRow;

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
    setRows(buildMatchRows(referencedExercises(f), library));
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
      setError(e instanceof ProgramFormatError ? e.message : `Não consegui ler isso: ${(e as Error).message}`);
    }
  };

  /** Let Claude read text the direct reader can't (spreadsheets, coach notes...). */
  const readWithAI = async (source: string) => {
    if (!library || aiBusy) return;
    setError('');
    if (source.length > MAX_SOURCE_CHARS) {
      setError(`Texto demais para uma importação (${Math.round(source.length / 1000)} mil caracteres). Tente uma aba ou algumas semanas por vez.`);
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
      if (!t.trim()) return setError('Esse arquivo parece vazio.');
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


  // A file picked before the exercise library has loaded is read as soon as it has.
  const [pendingRead, setPendingRead] = useState<string | null>(null);
  useEffect(() => {
    if (pendingRead != null && library) {
      read(pendingRead);
      setPendingRead(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingRead, library]);

  const onFile = async (f: File) => {
    const t = await f.text();
    setText(t);
    if (library) read(t);
    else setPendingRead(t);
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
      await navigator.share({ title: 'Pedido de programa (HealthLog)', text: instructions });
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
            const id = await withTimeout(saveImport(file, rows, name, settings.unit), 15_000, BUSY_STORAGE_MSG);
            navigate(`/programs/${id}`, { replace: true });
          } catch (e) {
            const err = e as Error;
            toast(`Não consegui salvar o programa: ${err.name && err.name !== 'Error' ? `${err.name}: ` : ''}${err.message}`, 'error');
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
          <Link to="/programs" className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-lg hover:bg-surface-2" aria-label="Voltar">
            <ArrowLeft size={20} />
          </Link>
        }
        title="Importar programa"
      />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        <Card className="space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles size={20} className="text-accent" />
            <h2 className="text-base font-bold">Pegar um programa de um chat de IA</h2>
          </div>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-zinc-300">
            <li>Copie as instruções abaixo.</li>
            <li>
              Cole em qualquer chat de IA (Claude, ChatGPT…) e preencha a parte <b>About me</b> (pode escrever em português): objetivos, dias por semana, equipamentos.
            </li>
            <li>Quando responder, copie a resposta inteira (ou baixe como arquivo) e traga de volta aqui.</li>
          </ol>
          <div className="flex gap-2">
            <Button variant="primary" className="flex-1" onClick={copyInstructions} disabled={!instructions}>
              {copied ? <Check size={18} /> : <ClipboardCopy size={18} />} {copied ? 'Copiado!' : 'Copiar instruções'}
            </Button>
            {'share' in navigator && (
              <Button onClick={share} disabled={!instructions} aria-label="Compartilhar instruções">
                <Share2 size={18} /> Compartilhar
              </Button>
            )}
          </div>
          <p className="text-xs text-zinc-500">
            Não precisa de chave de API. As instruções trazem o formato de importação e sua biblioteca de exercícios, então a IA usa nomes que o
            app reconhece.
          </p>
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center gap-2">
            <Wand2 size={20} className="text-accent" />
            <h2 className="text-base font-bold">Importar a resposta</h2>
          </div>
          <Button className="w-full" onClick={() => fileInput.current?.click()}>
            <FileUp size={18} /> Enviar arquivo (.md, .txt, .json)
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept=".md,.markdown,.txt,.json,text/markdown,text/plain,application/json"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
          />
          <div className="flex items-center gap-3 text-xs text-zinc-500">
            <div className="h-px flex-1 bg-line" /> ou cole <div className="h-px flex-1 bg-line" />
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            placeholder="Cole aqui a resposta inteira da IA…"
            className="w-full rounded-xl border border-line bg-bg p-3 font-mono text-[13px] outline-none focus:border-accent"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
          />
          <Button variant="primary" className="w-full" disabled={!text.trim() || !library} onClick={() => read(text)}>
            Ler programa
          </Button>
          {error && (
            <div className="flex gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
              <AlertTriangle size={18} className="mt-0.5 shrink-0" />
              <div className="whitespace-pre-wrap">
                {error}
                {hasKey && text.trim() ? (
                  <Button size="sm" className="mt-2" disabled={aiBusy} onClick={() => readWithAI(text)}>
                    <Bot size={16} /> Deixar a IA ler
                  </Button>
                ) : (
                  <p className="mt-2 text-xs text-red-300/70">Dica: cole este erro no chat de IA e peça para corrigir o programa.</p>
                )}
              </div>
            </div>
          )}
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet size={20} className="text-accent" />
            <h2 className="text-base font-bold">Planilha ou outro formato</h2>
          </div>
          <p className="text-sm text-zinc-300">
            Tem um programa no Excel/Google Planilhas, um PDF do treinador copiado como texto ou suas próprias anotações? A IA lê e converte.
            Você revisa tudo antes de salvar.
          </p>
          <Button className="w-full" disabled={aiBusy} onClick={() => sheetInput.current?.click()}>
            <FileSpreadsheet size={18} /> Enviar planilha (.xlsx, .csv)
          </Button>
          {hasKey ? (
            <>
              <Button className="w-full" disabled={aiBusy || !text.trim()} onClick={() => readWithAI(text)}>
                <Bot size={18} /> Deixar a IA ler o texto colado
              </Button>
              {aiBusy && (
                <p className="flex items-center gap-2 text-sm text-accent">
                  <Loader2 size={16} className="animate-spin" /> Lendo seu programa… pode levar até um minuto.
                </p>
              )}
              <p className="text-xs text-zinc-500">Usa sua chave da API da Anthropic, normalmente alguns centavos por importação.</p>
            </>
          ) : (
            <p className="text-xs text-zinc-500">
              O app transforma a planilha em texto e prepara uma mensagem para um chat de IA gratuito, que devolve um arquivo para você importar acima.
              (Opcional: com uma chave de API em Ajustes, o app lê direto.)
            </p>
          )}
          <p className="text-xs text-zinc-500">Google Planilhas: Arquivo → Fazer download → .xlsx ou .csv.</p>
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
        title="Pronto para um chat de IA"
      >
        <div className="space-y-3">
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-zinc-300">
            <li>Copie a mensagem abaixo (ela tem sua planilha e as instruções de formato).</li>
            <li>Cole em qualquer chat de IA (Claude, ChatGPT…).</li>
            <li>Copie a resposta e cole em <b>Importar a resposta</b>.</li>
          </ol>
          <div className="flex gap-2">
            <Button
              variant="primary"
              className="flex-1"
              onClick={async () => {
                if (prepared && (await copyText(prepared))) setPreparedCopied(true);
              }}
            >
              {preparedCopied ? <Check size={18} /> : <ClipboardCopy size={18} />} {preparedCopied ? 'Copiado!' : 'Copiar mensagem'}
            </Button>
            {'share' in navigator && (
              <Button onClick={() => prepared && navigator.share({ text: prepared }).catch(() => {})}>
                <Share2 size={18} /> Compartilhar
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
  const { resolve, created } = resolveRows(rows, (n) => file.newExercises?.find((x) => x.name.trim().toLowerCase() === n.toLowerCase()));
  const { program } = buildProgram(file, resolve, unit);
  program.name = name.trim() || file.name;
  await db.transaction('rw', db.exercises, db.programs, async () => {
    if (created.length) await db.exercises.bulkAdd(created);
    await db.programs.add(program);
  });
  return program.id;
}

// ---------------------------------------------------------------- review screen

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
  const hintFor = (n: string) => file.newExercises?.find((x) => x.name.trim().toLowerCase() === n.toLowerCase());
  const byId = useMemo(() => new Map(library.map((e) => [e.id, e])), [library]);

  // Build a preview using the current resolutions (new exercises keep their file name).
  const preview = useMemo(() => {
    const map = new Map(rows.map((r) => [r.name.toLowerCase(), r.resolution.kind === 'existing' ? r.resolution.id : `new:${r.name}`]));
    return buildProgram(file, (n) => map.get(n.trim().toLowerCase()) ?? `new:${n}`, props.unit);
  }, [file, rows, props.unit]);
  const display = (id: string) => (id.startsWith('new:') ? id.slice(4) : (byId.get(id)?.name ?? id));

  const startWeek = preview.program.currentWeekIndex;
  const w1 = preview.program.weeks[startWeek];
  const deloads = preview.program.weeks.map((w, i) => (w.isDeload ? i + 1 : 0)).filter(Boolean);

  return (
    <>
      <PageHeader
        left={
          <button type="button" onClick={props.onBack} className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-lg hover:bg-surface-2" aria-label="Voltar">
            <ArrowLeft size={20} />
          </button>
        }
        title="Revisar importação"
        right={
          <Button variant="primary" size="sm" disabled={props.saving} onClick={props.onSave}>
            <Check size={16} /> Salvar
          </Button>
        }
      />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        <Card className="space-y-3">
          <Field label="Nome do programa">
            <Input value={props.name} onChange={(e) => props.setName(e.target.value)} />
          </Field>
          {file.description && <p className="text-sm text-zinc-400">{file.description}</p>}
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-surface-2 px-2.5 py-1">{preview.program.weeks.length} semanas</span>
            <span className="rounded-full bg-surface-2 px-2.5 py-1">{w1.days.length} dias/semana</span>
            {deloads.length > 0 && <span className="rounded-full bg-sky-500/15 px-2.5 py-1 text-sky-300">Deload: semana {deloads.join(', ')}</span>}
            {file.rpeRamp ? <span className="rounded-full bg-surface-2 px-2.5 py-1">+{file.rpeRamp} RPE/semana</span> : null}
          </div>
          {props.notes.length > 0 && (
            <div className="space-y-1 rounded-xl bg-sky-500/10 p-3 text-sm text-sky-200">
              <p className="flex items-center gap-1.5 font-semibold">
                <Info size={16} /> Observações da IA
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

        <ExerciseMatchList rows={rows} setRows={setRows} library={library} hintFor={hintFor} />

        <section className="space-y-2">
          <h2 className="px-1 text-sm font-bold uppercase tracking-wide text-zinc-300">{startWeek > 0 ? `Prévia da semana ${startWeek + 1} (começa aqui)` : 'Prévia da semana 1'}</h2>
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
          <p className="px-1 text-xs text-zinc-500">Depois de salvar, o programa abre no editor para você ajustar o que quiser.</p>
        </section>

        <Button variant="primary" size="lg" className="w-full" disabled={props.saving} onClick={props.onSave}>
          {props.saving ? <Loader2 size={20} className="animate-spin" /> : <Check size={20} />} {props.saving ? 'Salvando…' : 'Salvar programa'}
        </Button>
      </main>

    </>
  );
}

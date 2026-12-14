import { AlertTriangle, ArrowLeft, Bot, Check, CheckCircle2, ClipboardCopy, FileUp, History, Info, Loader2, Share2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useExercises } from '../components/ExerciseBrowser';
import { buildMatchRows, ExerciseMatchList, resolveRows, type MatchRow } from '../components/ExerciseMatchReview';
import { Button, Card, PageHeader, cx } from '../components/ui';
import { useSettings } from '../db/hooks';
import type { WeightUnit } from '../db/types';
import { aiErrorMessage, extractHistoryMapping } from '../lib/ai';
import { parseCsv } from '../lib/csv';
import {
  applyMapping,
  buildHistoryInstructions,
  detectPreset,
  parseMappingText,
  type HistoryMapping,
  type ParsedHistory,
} from '../lib/historyImport';
import { countSameDayOverlaps, importHistory, type ImportResult } from '../lib/historyStore';
import { copyText } from '../lib/programExport';
import { ProgramFormatError } from '../lib/programFormat';

type Step = 'pick' | 'map' | 'review' | 'done';

const fmtDate = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });

async function fileToTable(file: File): Promise<string[][]> {
  if (file.name.toLowerCase().endsWith('.xlsx')) {
    const { default: readXlsxFile } = await import('read-excel-file/browser');
    const sheets = await readXlsxFile(file);
    const biggest = sheets.sort((a, b) => b.data.length - a.data.length)[0];
    return (biggest?.data ?? [])
      .map((r) => r.map((c) => (c == null ? '' : c instanceof Date ? c.toISOString() : String(c))))
      .filter((r) => r.some((c) => c.trim()));
  }
  return parseCsv(await file.text());
}

export default function ImportHistoryPage() {
  const settings = useSettings();
  const library = useExercises();
  const fileRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>('pick');
  const [fileName, setFileName] = useState('');
  const [table, setTable] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<HistoryMapping | null>(null);
  const [source, setSource] = useState('');
  const [fileUnit, setFileUnit] = useState<WeightUnit>(settings.unit);
  const [rows, setRows] = useState<MatchRow[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'' | 'reading' | 'ai' | 'import'>('');
  const [reply, setReply] = useState('');
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [progressMsg, setProgressMsg] = useState('');
  const [slow, setSlow] = useState(false);
  const [overlaps, setOverlaps] = useState(0);
  const [skipOverlaps, setSkipOverlaps] = useState(true);

  const parsed: ParsedHistory | null = useMemo(() => {
    if (!mapping || !table.length) return null;
    try {
      return applyMapping(table, { ...mapping, weightUnit: mapping.columns.unit ? mapping.weightUnit : fileUnit }, settings.unit);
    } catch {
      return null;
    }
  }, [mapping, table, fileUnit, settings.unit]);

  // Workouts on days that already have one (e.g. the same sessions logged in two apps).
  useEffect(() => {
    if (parsed) countSameDayOverlaps(parsed).then(setOverlaps);
  }, [parsed]);

  const exerciseNames = useMemo(() => {
    if (!table.length) return [];
    // Distinct names, most used first, from the mapping's exercise column (or a best guess for the AI prompt).
    const header = table[0];
    const guess = mapping?.columns.exercise ?? header.find((h) => /exerc|movement|lift|exerc[ií]cio/i.test(h)) ?? '';
    const i = header.findIndex((h) => h.trim().toLowerCase() === guess.trim().toLowerCase());
    if (i < 0) return [];
    const counts = new Map<string, number>();
    for (const r of table.slice(1)) {
      const n = (r[i] ?? '').trim();
      if (n) counts.set(n, (counts.get(n) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
  }, [table, mapping]);

  const prompt = useMemo(
    () => (table.length && library ? buildHistoryInstructions(table, exerciseNames.slice(0, 500), library, settings.unit) : ''),
    [table, exerciseNames, library, settings.unit],
  );

  /** Use a mapping (preset, chat reply or Claude) and move on to review. */
  const reviewWith = (m: HistoryMapping, label: string, t: string[][] = table): boolean => {
    if (!library) return false;
    setError('');
    try {
      const p = applyMapping(t, m, settings.unit);
      if (!p.workouts.length) throw new ProgramFormatError('Nenhum treino pôde ser lido com esse mapeamento. Confira se as colunas de data, exercício e reps estão certas.');
      setMapping(m);
      setSource(label);
      setFileUnit(m.weightUnit ?? settings.unit);
      const mapped = new Map((m.exerciseNames ?? []).map((x) => [x.source.trim().toLowerCase(), x.liftlog]));
      setRows(
        buildMatchRows(
          [...p.exerciseCounts.entries()]
            .sort((a, b) => b[1] - a[1])
            .map(([name, n]) => ({ name, detail: `${n} set${n === 1 ? '' : 's'}`, mappedTo: mapped.get(name.toLowerCase()) })),
          library,
        ),
      );
      setStep('review');
      window.scrollTo({ top: 0 });
      return true;
    } catch (e) {
      setError(e instanceof ProgramFormatError ? e.message : `Não consegui ler o arquivo com esse mapeamento: ${(e as Error).message}`);
      return false;
    }
  };

  const onFile = async (f: File) => {
    setError('');
    setBusy('reading');
    try {
      const t = await fileToTable(f);
      if (t.length < 2) throw new Error('O arquivo parece vazio.');
      setTable(t);
      setFileName(f.name);
      const preset = detectPreset(t[0]);
      if (!preset || !reviewWith(preset.mapping, `Reconhecido: ${preset.preset.label}`, t)) {
        setMapping(null);
        setStep('map');
      }
    } catch (e) {
      setError(`Não consegui ler esse arquivo: ${(e as Error).message}`);
    } finally {
      setBusy('');
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const askClaude = async () => {
    setBusy('ai');
    setError('');
    try {
      const m = await extractHistoryMapping(settings.ai, prompt);
      reviewWith(m, 'Colunas mapeadas pelo Claude');
    } catch (e) {
      setError(await aiErrorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const doImport = async () => {
    if (!parsed) return;
    setBusy('import');
    setError('');
    setSlow(false);
    setProgressMsg('Preparando…');
    const watchdog = setTimeout(() => setSlow(true), 30_000);
    try {
      const { resolve, created } = resolveRows(rows);
      const r = await importHistory(parsed, resolve, created, `${fileName} · importado em ${new Date().toLocaleDateString('pt-BR')}`, {
        skipDaysWithWorkouts: overlaps > 0 && skipOverlaps,
        onProgress: setProgressMsg,
      });
      setResult(r);
      setStep('done');
      window.scrollTo({ top: 0 });
    } catch (e) {
      const err = e as Error;
      setError(`A importação falhou: ${err.name && err.name !== 'Error' ? `${err.name}: ` : ''}${err.message}`);
    } finally {
      clearTimeout(watchdog);
      setBusy('');
      setProgressMsg('');
      setSlow(false);
    }
  };

  const hasKey = !!settings.ai.apiKey;
  const skippedTotal = parsed ? Object.values(parsed.skipped).reduce((a, b) => a + b, 0) : 0;
  const totalSets = parsed?.workouts.reduce((n, w) => n + w.sets.length, 0) ?? 0;

  return (
    <>
      <PageHeader
        left={
          <Link to="/settings" className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-lg hover:bg-surface-2" aria-label="Voltar">
            <ArrowLeft size={20} />
          </Link>
        }
        title="Importar histórico de treinos"
      />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        {step === 'pick' && (
          <Card className="space-y-3">
            <div className="flex items-center gap-2">
              <History size={20} className="text-accent" />
              <h2 className="text-base font-bold">Traga seus treinos antigos</h2>
            </div>
            <p className="text-sm text-zinc-300">
              Envie o CSV (ou Excel) exportado do seu app antigo. Exportações do Strong e do Hevy são reconhecidas sozinhas. Para outros formatos,
              um chat de IA diz ao app o que cada coluna significa, e o próprio app converte todas as linhas, mesmo anos de dados.
            </p>
            <Button variant="primary" className="w-full" disabled={!!busy || !library} onClick={() => fileRef.current?.click()}>
              {busy === 'reading' ? <Loader2 size={18} className="animate-spin" /> : <FileUp size={18} />} Escolher arquivo (.csv, .xlsx)
            </Button>
            <p className="text-xs text-zinc-500">Nada é enviado para lugar nenhum; o arquivo é lido neste celular. Importar o mesmo arquivo duas vezes não cria duplicados.</p>
          </Card>
        )}
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.tsv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
        />

        {step === 'map' && (
          <>
            <Card className="space-y-2">
              <p className="text-sm">
                <b>{fileName}</b>: {(table.length - 1).toLocaleString('pt-BR')} linhas, {table[0]?.length} colunas
              </p>
              <p className="truncate text-xs text-muted">Colunas: {table[0]?.join(' · ')}</p>
            </Card>

            <Card className="space-y-3">
              <h2 className="text-base font-bold">1. Pergunte a um chat de IA o que as colunas significam</h2>
              <ol className="list-decimal space-y-1 pl-5 text-sm text-zinc-300">
                <li>Copie a mensagem (ela tem os nomes das colunas, algumas linhas de exemplo e os nomes dos exercícios, não o arquivo inteiro).</li>
                <li>Cole em qualquer chat de IA (Claude, ChatGPT…).</li>
                <li>Cole a resposta abaixo e toque em <b>Usar este mapeamento</b>.</li>
              </ol>
              <div className="flex gap-2">
                <Button
                  variant="primary"
                  className="flex-1"
                  onClick={async () => {
                    if (await copyText(prompt)) {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2500);
                    }
                  }}
                >
                  {copied ? <Check size={18} /> : <ClipboardCopy size={18} />} {copied ? 'Copiado!' : 'Copiar mensagem'}
                </Button>
                {'share' in navigator && (
                  <Button onClick={() => navigator.share({ text: prompt }).catch(() => {})}>
                    <Share2 size={18} /> Compartilhar
                  </Button>
                )}
              </div>
              <textarea
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                rows={6}
                placeholder="Cole aqui a resposta da IA…"
                className="w-full rounded-xl border border-line bg-bg p-3 font-mono text-[13px] outline-none focus:border-accent"
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
              />
              <Button
                className="w-full"
                disabled={!reply.trim()}
                onClick={() => {
                  try {
                    reviewWith(parseMappingText(reply), 'Colunas mapeadas pelo seu chat de IA');
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                Usar este mapeamento
              </Button>
            </Card>

            <Card className="space-y-2">
              <h2 className="text-base font-bold">…ou deixe o app perguntar ao Claude</h2>
              {hasKey ? (
                <Button className="w-full" disabled={busy === 'ai'} onClick={askClaude}>
                  {busy === 'ai' ? <Loader2 size={18} className="animate-spin" /> : <Bot size={18} />}
                  {busy === 'ai' ? 'Lendo as colunas…' : 'Mapear colunas com o Claude'}
                </Button>
              ) : (
                <p className="text-sm text-muted">
                  Precisa de uma chave de API (<Link to="/settings" className="text-accent underline">Ajustes</Link>). A opção do chat acima funciona sem chave.
                </p>
              )}
            </Card>
          </>
        )}

        {step === 'review' && parsed && library && (
          <>
            <Card className="space-y-3">
              <p className="flex items-center gap-2 text-sm text-accent">
                <CheckCircle2 size={16} /> {source}
              </p>
              <div className="grid grid-cols-3 gap-2 text-center">
                <Stat label="Treinos" value={parsed.workouts.length.toLocaleString('pt-BR')} />
                <Stat label="Séries" value={totalSets.toLocaleString('pt-BR')} />
                <Stat label="Exercícios" value={String(parsed.exerciseCounts.size)} />
              </div>
              {parsed.workouts.length > 0 && (
                <p className="text-center text-sm text-muted">
                  {fmtDate(parsed.workouts[0].startedAt)} → {fmtDate(parsed.workouts[parsed.workouts.length - 1].startedAt)}
                </p>
              )}
              {!mapping?.columns.unit && (
                <div className="flex items-center gap-2 text-sm">
                  <span className="flex-1">As cargas no arquivo estão em</span>
                  <div className="flex rounded-lg bg-bg p-0.5">
                    {(['kg', 'lb'] as const).map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => setFileUnit(u)}
                        className={cx('rounded-md px-3 py-1 font-bold', fileUnit === u ? 'bg-accent text-accent-ink' : 'text-zinc-400')}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {fileUnit !== settings.unit && !mapping?.columns.unit && (
                <p className="text-xs text-muted">
                  Elas serão convertidas para {settings.unit} (a unidade do app).
                </p>
              )}
              {[...parsed.warnings, ...(mapping?.notes ?? [])].map((w) => (
                <p key={w} className="flex gap-2 text-sm text-sky-200">
                  <Info size={16} className="mt-0.5 shrink-0" /> {w}
                </p>
              ))}
              {overlaps > 0 && (
                <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                  <p className="flex gap-2 text-amber-200">
                    <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                    {overlaps.toLocaleString('pt-BR')} destes treinos caem em dias que já têm treino no app (por exemplo, as mesmas sessões registradas em
                    outro app que você importou).
                  </p>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={skipOverlaps} onChange={(e) => setSkipOverlaps(e.target.checked)} className="h-5 w-5 accent-lime-400" />
                    Pular esses dias (recomendado se os apps se sobrepõem)
                  </label>
                </div>
              )}
              {skippedTotal > 0 && (
                <details className="text-sm text-muted">
                  <summary>{skippedTotal.toLocaleString('pt-BR')} linhas ignoradas</summary>
                  <ul className="mt-1 list-disc pl-5">
                    {Object.entries(parsed.skipped).map(([reason, n]) => (
                      <li key={reason}>
                        {reason}: {n.toLocaleString('pt-BR')}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </Card>

            <Card className="space-y-2">
              <h2 className="text-sm font-bold">Confira alguns treinos</h2>
              {[parsed.workouts[parsed.workouts.length - 1], parsed.workouts[0]]
                .filter((w, i, a) => w && a.indexOf(w) === i)
                .map((w) => (
                  <div key={w.key} className="rounded-xl bg-bg p-3 text-sm">
                    <p className="font-semibold">
                      {w.name} · {new Date(w.startedAt).toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short' })}
                    </p>
                    <ul className="mt-1 space-y-0.5 text-zinc-300">
                      {[...new Set(w.sets.map((s) => s.exercise))].slice(0, 6).map((ex) => (
                        <li key={ex} className="truncate">
                          {ex}:{' '}
                          <span className="text-muted tabular-nums">
                            {w.sets
                              .filter((s) => s.exercise === ex)
                              .map((s) => `${s.type === 'warmup' ? 'Aq ' : s.type === 'drop' ? 'D ' : ''}${s.weight}×${s.reps}`)
                              .join(', ')}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              <p className="text-xs text-zinc-500">Cargas mostradas em {settings.unit}. Se datas ou números parecerem errados, volte e corrija o mapeamento.</p>
            </Card>

            <ExerciseMatchList rows={rows} setRows={setRows} library={library} />

            <div className="flex gap-2">
              <Button onClick={() => setStep(detectPreset(table[0]) ? 'pick' : 'map')}>Voltar</Button>
              <Button variant="primary" size="lg" className="flex-1" disabled={busy === 'import'} onClick={doImport}>
                {busy === 'import' ? <Loader2 size={20} className="animate-spin" /> : <Check size={20} />}
                {(() => {
                  const n = parsed.workouts.length - (skipOverlaps ? overlaps : 0);
                  return `Importar ${n.toLocaleString('pt-BR')} treino${n === 1 ? '' : 's'}`;
                })()}
              </Button>
            </div>
            {busy === 'import' && (
              <div className="space-y-1 text-center text-sm">
                <p className="text-accent">{progressMsg}</p>
                {slow && (
                  <p className="text-amber-300">
                    Está demorando muito mais que o normal (costuma levar poucos segundos). O app pode estar aberto em outra janela ou aba, o que bloqueia o salvamento: feche todas as janelas do app (inclusive nos apps recentes), abra de novo e tente outra vez. Seus dados estão seguros; importar de novo não cria duplicados.
                  </p>
                )}
              </div>
            )}
          </>
        )}

        {step === 'done' && result && (
          <Card className="space-y-3 text-center">
            <CheckCircle2 size={40} className="mx-auto text-accent" />
            <p className="text-xl font-black">
              {result.workouts.toLocaleString('pt-BR')} treino{result.workouts === 1 ? '' : 's'} importado{result.workouts === 1 ? '' : 's'}
            </p>
            <p className="text-sm text-muted">
              {result.sets.toLocaleString('pt-BR')} séries
              {result.duplicates ? ` · ${result.duplicates.toLocaleString('pt-BR')} já estavam no app (ignorados)` : ''}
              {result.createdExercises ? ` · ${result.createdExercises} exercícios novos` : ''}
            </p>
            <p className="text-sm text-zinc-300">Gráficos, recordes e retrospectiva agora incluem esse histórico. As marcas de recorde foram recalculadas em tudo.</p>
            <div className="flex gap-2">
              <Link to="/settings" className="flex-1">
                <Button className="w-full">Concluir</Button>
              </Link>
              <Link to="/progress" className="flex-1">
                <Button variant="primary" className="w-full">
                  Ver progresso
                </Button>
              </Link>
            </div>
            <p className="text-xs text-zinc-500">Mudou de ideia? Ajustes → Histórico importado → Desfazer.</p>
          </Card>
        )}

        {error && (
          <div className="flex gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" />
            <div className="whitespace-pre-wrap">{error}</div>
          </div>
        )}
      </main>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-bg p-2">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="text-xl font-black tabular-nums">{value}</p>
    </div>
  );
}

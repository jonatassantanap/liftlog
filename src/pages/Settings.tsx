import { disconnect as driveDisconnect, redirectUri as driveRedirectUri, startAuth as startDriveAuth, validToken } from '../lib/googleDrive';
import { isAndroid, previewChime } from '../lib/restAudio';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate } from 'react-router-dom';
import { listImports, recomputePRs, undoImport } from '../lib/historyStore';
import { ChevronLeft, ChevronRight, Download, Eye, EyeOff, Flame, HardDrive, Plus, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, Field, IconButton, Input, NumberInput, PageHeader, Section, Segmented, Select, Toggle, cx } from '../components/ui';
import { downloadBackup, importBackup } from '../db/backup';
import { SpreadsheetButton } from '../components/ExportButtons';
import { BackupButton } from '../components/BackupButton';
import { db, updateSettings } from '../db/db';
import { useSettings } from '../db/hooks';
import type { RestVolume, Settings, WarmupTemplate, WeightUnit } from '../db/types';
import { uid } from '../lib/id';

const KG_PER_LB = 0.45359237;

/** Convert every stored weight to a new unit. */
async function convertAllWeights(from: WeightUnit, to: WeightUnit, s: Settings) {
  if (from === to) return;
  const f = to === 'kg' ? KG_PER_LB : 1 / KG_PER_LB;
  const r = (v: number) => Math.round(v * f * 4) / 4;
  await db.transaction('rw', [db.setLogs, db.bodyweights, db.settings], async () => {
    await db.setLogs.toCollection().modify((l) => {
      l.weight = r(l.weight);
      if (l.e1rm != null) l.e1rm = r(l.e1rm);
    });
    await db.bodyweights.toCollection().modify((b) => {
      b.weight = Math.round(b.weight * f * 10) / 10;
    });
    await db.settings.put({
      ...s,
      unit: to,
      barbells: s.barbells.map((b) => ({ ...b, weight: r(b.weight) })),
      plates: s.plates.map((p) => ({ ...p, weight: r(p.weight) })),
      creatine: s.creatine && {
        ...s.creatine,
        expected: Math.round(s.creatine.expected * f * 10) / 10,
        low: Math.round(s.creatine.low * f * 10) / 10,
        high: Math.round(s.creatine.high * f * 10) / 10,
        weight: Math.round(s.creatine.weight * f * 10) / 10,
      },
      weightPlan: s.weightPlan && {
        ...s.weightPlan,
        startWeight: Math.round(s.weightPlan.startWeight * f * 10) / 10,
        weeklyChange: Math.round(s.weightPlan.weeklyChange * f * 100) / 100,
      },
    });
  });
}

const LB_PLATES = [45, 35, 25, 10, 5, 2.5].map((weight) => ({ weight, count: weight >= 25 ? 6 : 4 }));
const KG_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25].map((weight) => ({ weight, count: weight >= 20 ? 6 : 4 }));

export default function SettingsPage() {
  const s = useSettings();
  const navigate = useNavigate();
  const set = (patch: Partial<Settings>) => updateSettings(patch);

  /** New baseline → re-evaluate saved PR badges across all history. */
  const changeBaseline = async (date: string | undefined) => {
    await set({ prBaselineDate: date });
    const ids = [...new Set((await db.setLogs.toArray()).map((l) => l.exerciseId))];
    await recomputePRs(ids, { prBaselineDate: date });
  };

  const changeUnit = async (unit: WeightUnit) => {
    if (unit === s.unit) return;
    const logged = await db.setLogs.count();
    const msg = logged
      ? `Converter as ${logged} séries registradas, pesagens, barras e anilhas de ${s.unit} para ${unit}?\n\nCancelar = só trocar o rótulo.`
      : `Mudar para ${unit}? O peso das barras será convertido e as anilhas voltam a um jogo padrão em ${unit}.`;
    if (confirm(msg)) {
      await convertAllWeights(s.unit, unit, s);
      if (!logged) await set({ plates: unit === 'lb' ? LB_PLATES : KG_PLATES });
    } else {
      await set({ unit });
    }
  };

  return (
    <>
      <PageHeader
        title="Ajustes"
        left={
          <IconButton label="Voltar" className="-ml-2" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>
            <ChevronLeft size={22} />
          </IconButton>
        }
      />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        <Link to="/nutrition/gasto" className="flex items-center gap-3 rounded-2xl border border-line/60 bg-surface p-4">
          <Flame size={20} className="shrink-0 text-accent" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Nutrição: TMB, atividade e TEF</span>
            <span className="block text-xs text-muted">O gasto energético usado no balanço do dia</span>
          </span>
          <ChevronRight size={18} className="text-zinc-600" />
        </Link>
        <Section title="Treino">
          <div className="grid grid-cols-2 gap-3">
            <Field group label="Unidade">
              <Segmented value={s.unit} options={['kg', 'lb']} onChange={(v) => changeUnit(v as WeightUnit)} />
            </Field>
            <Field group label="Mostrar intensidade como">
              <Segmented value={s.intensityDisplay} options={['rpe', 'rir']} labels={['RPE', 'RIR']} onChange={(v) => set({ intensityDisplay: v as 'rpe' | 'rir' })} />
            </Field>
            <Field label="Descanso padrão (seg)">
              <NumberInput value={s.defaultRestSec} step={15} min={0} onValue={(v) => set({ defaultRestSec: v ?? 0 })} className="h-11" />
            </Field>
            <Field label="Fórmula do 1RM est.">
              <Select value={s.e1rmFormula} onChange={(e) => set({ e1rmFormula: e.target.value as Settings['e1rmFormula'] })}>
                <option value="epley">Epley</option>
                <option value="brzycki">Brzycki</option>
              </Select>
            </Field>
          </div>
          <Field group label="Contar recordes a partir de" hint="Os selos de recorde só consideram séries desta data em diante. O histórico nunca é apagado.">
            <div className="flex gap-2">
              <Input type="date" value={s.prBaselineDate ?? ''} onChange={(e) => changeBaseline(e.target.value || undefined)} />
              {s.prBaselineDate && (
                <Button onClick={() => changeBaseline(undefined)} aria-label="Limpar data">
                  <X size={16} />
                </Button>
              )}
            </div>
          </Field>
          <div className="flex gap-4 text-sm">
            <Toggle label="Som do descanso" checked={s.restTimerSound} onChange={(v) => set({ restTimerSound: v })} />
            <Toggle label="Vibrar" checked={s.restTimerVibrate} onChange={(v) => set({ restTimerVibrate: v })} />
          </div>
          {s.restTimerSound && (
            <Field group label="Volume do alarme de fim de descanso" hint="Toque em uma opção para ouvir. O som também depende do volume de mídia do celular.">
              <Segmented
                value={s.restTimerVolume ?? 'high'}
                options={['low', 'medium', 'high', 'max']}
                labels={['Baixo', 'Médio', 'Alto', 'Máximo']}
                onChange={(v) => {
                  previewChime(v as RestVolume);
                  void set({ restTimerVolume: v as RestVolume });
                }}
              />
            </Field>
          )}
          {s.restTimerSound && (
            <div className="space-y-1">
              {isAndroid() ? (
                <>
                  <Toggle
                    label="Garantir o bipe com a tela bloqueada (pausa a música)"
                    checked={s.restTimerTrackAndroid === true}
                    onChange={(v) => set({ restTimerTrackAndroid: v })}
                  />
                  <p className="text-xs text-muted">
                    Desligado (padrão): no fim do descanso toca um bipe curto, que só abaixa a sua música por um instante, sem pausar; com o app em segundo plano, chega também a
                    notificação. Ligado: o descanso vira uma faixa de áudio que mantém o app acordado mesmo com a tela bloqueada, mas pausa a música (Spotify etc.). Use só se o
                    bipe falhar com a tela bloqueada.
                  </p>
                </>
              ) : (
                <>
                  <Toggle label="Tocar também com o app em segundo plano" checked={s.restTimerBackground !== false} onChange={(v) => set({ restTimerBackground: v })} />
                  <p className="text-xs text-muted">
                    O iPhone pausa o app quando você sai dele. Ligado, o descanso vira uma faixa de áudio (silêncio + bipes no fim) que o celular continua tocando com o app
                    fechado ou a tela bloqueada. Efeito colateral: como qualquer áudio, ela pausa a música de outros apps (Spotify etc.) durante o descanso. O som sai pelo volume
                    de mídia, não pelo da campainha.
                  </p>
                </>
              )}
            </div>
          )}
        </Section>

        <Section title="Barras">
          {s.barbells.map((b) => (
            <div key={b.id} className="flex items-center gap-2">
              <input
                type="radio"
                name="defaultBar"
                checked={s.defaultBarbellId === b.id}
                onChange={() => set({ defaultBarbellId: b.id })}
                className="h-5 w-5 accent-lime-400"
                aria-label={`Barra padrão: ${b.name}`}
              />
              <Input
                value={b.name}
                onChange={(e) => set({ barbells: s.barbells.map((x) => (x.id === b.id ? { ...x, name: e.target.value } : x)) })}
              />
              <NumberInput
                value={b.weight}
                step={0.5}
                min={0}
                onValue={(v) => set({ barbells: s.barbells.map((x) => (x.id === b.id ? { ...x, weight: v ?? 0 } : x)) })}
                className="h-11 w-24"
              />
              <span className="text-sm text-muted">{s.unit}</span>
              <IconButton
                label="Remover barra"
                disabled={s.barbells.length <= 1}
                onClick={() => {
                  const barbells = s.barbells.filter((x) => x.id !== b.id);
                  set({ barbells, defaultBarbellId: s.defaultBarbellId === b.id ? barbells[0].id : s.defaultBarbellId });
                }}
              >
                <Trash2 size={18} />
              </IconButton>
            </div>
          ))}
          <Button size="sm" onClick={() => set({ barbells: [...s.barbells, { id: uid(), name: 'Nova barra', weight: s.unit === 'kg' ? 20 : 45 }] })}>
            <Plus size={16} /> Adicionar barra
          </Button>
          <p className="text-xs text-zinc-500">A barra marcada é a padrão na calculadora de anilhas.</p>
        </Section>

        <Section title="Anilhas disponíveis">
          <p className="text-xs text-muted">Total de anilhas que você tem (dos dois lados). A calculadora só usa pares.</p>
          <div className="grid grid-cols-[1fr_1fr_2.25rem] gap-2 text-[11px] font-semibold uppercase text-muted">
            <span>Peso ({s.unit})</span>
            <span>Quantidade</span>
            <span />
          </div>
          {[...s.plates]
            .map((p, i) => ({ p, i }))
            .sort((a, b) => b.p.weight - a.p.weight)
            .map(({ p, i }) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_2.25rem] items-center gap-2">
                <NumberInput
                  value={p.weight}
                  step={0.25}
                  min={0}
                  onValue={(v) => set({ plates: s.plates.map((x, k) => (k === i ? { ...x, weight: v ?? 0 } : x)) })}
                />
                <NumberInput
                  value={p.count}
                  step={2}
                  min={0}
                  onValue={(v) => set({ plates: s.plates.map((x, k) => (k === i ? { ...x, count: v ?? 0 } : x)) })}
                />
                <IconButton label="Remover anilha" onClick={() => set({ plates: s.plates.filter((_, k) => k !== i) })}>
                  <Trash2 size={16} />
                </IconButton>
              </div>
            ))}
          <Button size="sm" onClick={() => set({ plates: [...s.plates, { weight: 0.5, count: 2 }] })}>
            <Plus size={16} /> Adicionar anilha
          </Button>
        </Section>

        <Section title="Modelos de aquecimento">
          <p className="text-xs text-muted">Percentual da carga da primeira série válida. 0% = barra vazia.</p>
          {s.warmupTemplates.map((t) => (
            <WarmupTemplateEditor
              key={t.id}
              template={t}
              isDefault={s.defaultWarmupTemplateId === t.id}
              canDelete={s.warmupTemplates.length > 1}
              onMakeDefault={() => set({ defaultWarmupTemplateId: t.id })}
              onChange={(nt) => set({ warmupTemplates: s.warmupTemplates.map((x) => (x.id === t.id ? nt : x)) })}
              onDelete={() => {
                const warmupTemplates = s.warmupTemplates.filter((x) => x.id !== t.id);
                set({
                  warmupTemplates,
                  defaultWarmupTemplateId: s.defaultWarmupTemplateId === t.id ? warmupTemplates[0].id : s.defaultWarmupTemplateId,
                });
              }}
            />
          ))}
          <Button
            size="sm"
            onClick={() =>
              set({
                warmupTemplates: [
                  ...s.warmupTemplates,
                  { id: uid(), name: 'Novo modelo', steps: [{ percent: 50, reps: 5 }, { percent: 75, reps: 3 }] },
                ],
              })
            }
          >
            <Plus size={16} /> Adicionar modelo
          </Button>
        </Section>

        <AISection s={s} />
        <HistorySection />
        <DriveSection />
        <BackupSection />
      </main>
    </>
  );
}

// ---------------------------------------------------------------- pieces

function WarmupTemplateEditor({
  template: t,
  isDefault,
  canDelete,
  onMakeDefault,
  onChange,
  onDelete,
}: {
  template: WarmupTemplate;
  isDefault: boolean;
  canDelete: boolean;
  onMakeDefault: () => void;
  onChange: (t: WarmupTemplate) => void;
  onDelete: () => void;
}) {
  return (
    <div className="space-y-2 rounded-xl border border-line/60 bg-bg p-3">
      <div className="flex items-center gap-2">
        <Input value={t.name} onChange={(e) => onChange({ ...t, name: e.target.value })} className="h-9" />
        <Button size="sm" variant={isDefault ? 'primary' : 'secondary'} onClick={onMakeDefault}>
          {isDefault ? 'Padrão' : 'Tornar padrão'}
        </Button>
        <IconButton label="Excluir modelo" disabled={!canDelete} onClick={onDelete}>
          <Trash2 size={16} />
        </IconButton>
      </div>
      <div className="flex flex-wrap gap-2">
        {t.steps.map((st, i) => (
          <div key={i} className="flex items-center gap-1 rounded-lg bg-surface p-1">
            <NumberInput
              value={st.percent}
              min={0}
              max={100}
              step={5}
              className="h-8 w-14"
              onValue={(v) => onChange({ ...t, steps: t.steps.map((x, k) => (k === i ? { ...x, percent: v ?? 0 } : x)) })}
              aria-label="Percentual"
            />
            <span className="text-xs text-muted">%×</span>
            <NumberInput
              value={st.reps}
              min={1}
              className="h-8 w-12"
              onValue={(v) => onChange({ ...t, steps: t.steps.map((x, k) => (k === i ? { ...x, reps: v ?? 1 } : x)) })}
              aria-label="Reps"
            />
            <IconButton label="Remover etapa" className="h-7 w-7" onClick={() => onChange({ ...t, steps: t.steps.filter((_, k) => k !== i) })}>
              <X size={14} />
            </IconButton>
          </div>
        ))}
        <Button size="sm" onClick={() => onChange({ ...t, steps: [...t.steps, { percent: 90, reps: 1 }] })}>
          <Plus size={14} />
        </Button>
      </div>
    </div>
  );
}

const MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (recomendado)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (mais barato)' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (o mais barato)' },
];

function AISection({ s }: { s: Settings }) {
  const [show, setShow] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const setAI = (patch: Partial<Settings['ai']>) => {
    setTest(null);
    return updateSettings({ ai: { ...s.ai, provider: 'anthropic', ...patch } });
  };
  const custom = !MODELS.some((m) => m.id === s.ai.model);
  return (
    <Section title="Assistente de IA (Claude)">
      <p className="text-xs text-muted">
        Opcional. Deixa o HealthLog ler planilhas e textos bagunçados sozinho, sem copiar e colar num chat. Crie uma chave em <b>console.anthropic.com</b> → API keys (você paga a Anthropic
        por uso, geralmente centavos). A chave fica só neste aparelho, é enviada só para a Anthropic e, por padrão, fica fora dos backups.
      </p>
      <Field group label="Chave de API">
        <div className="flex gap-2">
          <Input
            type={show ? 'text' : 'password'}
            value={s.ai.apiKey}
            onChange={(e) => setAI({ apiKey: e.target.value.trim() })}
            placeholder="sk-ant-…"
            autoComplete="off"
            spellCheck={false}
          />
          <IconButton label={show ? 'Esconder chave' : 'Mostrar chave'} className="h-11 w-11" onClick={() => setShow((v) => !v)}>
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </IconButton>
        </div>
      </Field>
      <Field label="Modelo">
        <Select value={custom ? '__custom' : s.ai.model} onChange={(e) => e.target.value !== '__custom' && setAI({ model: e.target.value })}>
          {MODELS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
          {custom && <option value="__custom">{s.ai.model}</option>}
        </Select>
      </Field>
      <Button
        size="sm"
        disabled={!s.ai.apiKey || testing}
        onClick={async () => {
          setTesting(true);
          try {
            const { testConnection } = await import('../lib/ai');
            setTest({ ok: true, msg: `Conectado: ${await testConnection(s.ai)}` });
          } catch (e) {
            const { aiErrorMessage } = await import('../lib/ai');
            setTest({ ok: false, msg: await aiErrorMessage(e) });
          } finally {
            setTesting(false);
          }
        }}
      >
        {testing ? 'Testando…' : 'Testar chave'}
      </Button>
      {test && <p className={cx('text-sm', test.ok ? 'text-accent' : 'text-danger')}>{test.msg}</p>}
    </Section>
  );
}

function BackupSection() {
  const s = useSettings();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [includePhotos, setIncludePhotos] = useState(true);
  const [includeKey, setIncludeKey] = useState(false);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [usage, setUsage] = useState('');

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted);
    navigator.storage?.estimate?.().then((e) => {
      if (e.usage != null) setUsage(`${(e.usage / 1024 / 1024).toFixed(1).replace('.', ',')} MB em uso`);
    });
  }, []);

  const onExport = async () => {
    setBusy(true);
    try {
      await downloadBackup({ includePhotos, stripApiKey: !includeKey });
      setMsg('Backup baixado.');
    } catch (e) {
      setMsg(`Falha ao exportar: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const onImport = async (file: File) => {
    if (!confirm('Importar SUBSTITUI todos os dados deste aparelho pelos do backup. Continuar?')) return;
    setBusy(true);
    try {
      const json = JSON.parse(await file.text());
      const { counts } = await importBackup(json);
      setMsg(`Importado: ${counts.programs} programas, ${counts.workouts} treinos, ${counts.setLogs} séries, ${counts.exercises} exercícios, ${counts.foodEntries ?? 0} registros de alimentação.`);
    } catch (e) {
      setMsg(`Falha ao importar: ${(e as Error).message}`);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <Section title="Dados e backup">
      {s.googleClientId && <BackupButton label="Fazer backup no Google Drive agora" />}
      <div className="grid grid-cols-2 gap-2">
        <Button variant={s.googleClientId ? 'secondary' : 'primary'} disabled={busy} onClick={onExport}>
          <Download size={18} /> {s.googleClientId ? 'Baixar arquivo' : 'Fazer backup agora'}
        </Button>
        <Button disabled={busy} onClick={() => fileRef.current?.click()}>
          <Upload size={18} /> Importar JSON
        </Button>
        <SpreadsheetButton className="col-span-2" />
      </div>
      <p className="text-xs text-muted">Os dois exportam tudo: treinos, dieta, cofrinho e pesagens. O backup (JSON) restaura o app; as planilhas abrem no Excel/Numbers.</p>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])}
      />
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        <Toggle label="Incluir fotos" checked={includePhotos} onChange={setIncludePhotos} />
        <Toggle label="Incluir chave de API" checked={includeKey} onChange={setIncludeKey} />
        <Toggle label="Oferecer backup após cada treino" checked={s.backupAfterWorkout} onChange={(v) => updateSettings({ backupAfterWorkout: v })} />
        <Toggle
          label="Backup do dia na primeira anotação (peso, treino ou refeição)"
          checked={s.dailyBackup !== false}
          onChange={(v) => updateSettings({ dailyBackup: v })}
        />
      </div>
      <p className="text-xs text-muted">
        Último backup: {s.lastBackupAt ? new Date(s.lastBackupAt).toLocaleString('pt-BR') : 'nunca'}. No iPhone, escolha <b>Salvar em Arquivos → iCloud Drive</b> para a
        cópia sobreviver se você perder o celular. Para restaurar num celular novo, instale o HealthLog e use Importar JSON.
      </p>
      {msg && <p className="text-sm text-accent">{msg}</p>}
      <div className="flex items-center gap-2 rounded-xl bg-bg p-3 text-xs text-muted">
        <HardDrive size={16} className="shrink-0" />
        <span className="flex-1">
          {persisted ? 'Armazenamento persistente liberado: o navegador não vai apagar seus dados.' : 'O navegador pode limpar o armazenamento se faltar espaço.'}
          {usage && ` ${usage}.`}
        </span>
        {persisted === false && (
          <Button size="sm" onClick={() => navigator.storage.persist().then(setPersisted)}>
            Pedir
          </Button>
        )}
      </div>
    </Section>
  );
}

function HistorySection() {
  const imports = useLiveQuery(() => listImports(), []);
  const [busy, setBusy] = useState(false);
  return (
    <Section title="Histórico de treinos">
      <p className="text-xs text-muted">Traga anos de treinos de outro app (Strong, Hevy, planilhas…) ou leve os seus para outro lugar.</p>
      <div className="grid grid-cols-2 gap-2">
        <Link to="/history/import">
          <Button className="w-full">
            <Upload size={18} /> Importar histórico
          </Button>
        </Link>
        <SpreadsheetButton className="w-full" />
      </div>
      <p className="text-xs text-zinc-500">As planilhas levam treino e dieta (um .zip com vários CSV); o treinos.csv de dentro pode ser importado de volta.</p>
      {!!imports?.length && (
        <ul className="divide-y divide-line/50 rounded-xl bg-bg">
          {imports.map((i) => (
            <li key={i.importId} className="flex items-center gap-2 p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{i.label}</p>
                <p className="text-xs text-muted">
                  {i.workouts} treinos · {new Date(i.from).toLocaleDateString('pt-BR')} – {new Date(i.to).toLocaleDateString('pt-BR')}
                </p>
              </div>
              <Button
                size="sm"
                variant="danger"
                disabled={busy}
                onClick={async () => {
                  if (!confirm(`Remover os ${i.workouts} treinos desta importação? Os treinos que você registrou no app não são afetados.`)) return;
                  setBusy(true);
                  try {
                    await undoImport(i.importId);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Desfazer
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function CopyValue({ value }: { value: string }) {
  const [ok, setOk] = useState(false);
  return (
    <span className="flex items-center gap-2 rounded-lg bg-bg px-2 py-1.5">
      <code className="min-w-0 flex-1 break-all text-[12px] text-zinc-200">{value}</code>
      <Button
        size="sm"
        onClick={async () => {
          const { copyText } = await import('../lib/programExport');
          if (await copyText(value)) {
            setOk(true);
            setTimeout(() => setOk(false), 2000);
          }
        }}
      >
        {ok ? 'Copiado' : 'Copiar'}
      </Button>
    </span>
  );
}

function DriveSection() {
  const s = useSettings();
  const [clientId, setClientId] = useState(s.googleClientId ?? '');
  const [, force] = useState(0);
  useEffect(() => setClientId(s.googleClientId ?? ''), [s.googleClientId]);
  const connected = !!validToken();
  const origin = location.origin;
  const redirect = driveRedirectUri();
  const saveId = (v: string) => updateSettings({ googleClientId: v.trim() || undefined });

  return (
    <Section title="Backup no Google Drive">
      <p className="text-xs text-muted">
        Faz backup direto numa pasta <b>LiftLog Backups</b> do seu Google Drive, automaticamente após os treinos quando você está conectado.
        O app só enxerga os arquivos que ele mesmo cria lá. O Google exige uma configuração única (uns 10 minutos), porque todo app que usa o
        Drive precisa do seu próprio "client ID".
      </p>
      <details className="rounded-xl bg-bg p-3 text-sm" open={!s.googleClientId}>
        <summary className="cursor-pointer font-semibold">Passo a passo (só uma vez)</summary>
        <ol className="mt-2 list-decimal space-y-2 pl-5 text-zinc-300">
          <li>
            Num computador (é mais fácil), abra <b>console.cloud.google.com</b> e entre com a conta Google cujo Drive você quer usar.
            Crie um projeto, por exemplo "HealthLog".
          </li>
          <li>
            Procure <b>Google Drive API</b> e clique em <b>Enable</b> (Ativar).
          </li>
          <li>
            Abra <b>Google Auth Platform</b> (ou "OAuth consent screen"). Preencha um nome de app (HealthLog) e seu e-mail. Público: <b>External</b>,
            deixe em <b>Testing</b> e adicione seu próprio Gmail em <b>Test users</b>.
          </li>
          <li>
            Vá em <b>Clients → Create client → Web application</b>. Adicione:
            <div className="mt-1 space-y-1">
              <span className="block text-xs text-muted">Authorized JavaScript origin (origem autorizada):</span>
              <CopyValue value={origin} />
              <span className="block text-xs text-muted">Authorized redirect URI (URI de redirecionamento):</span>
              <CopyValue value={redirect} />
            </div>
          </li>
          <li>Crie, copie o <b>Client ID</b> (termina em .apps.googleusercontent.com) e cole abaixo.</li>
        </ol>
      </details>
      <Field label="Client ID do Google">
        <Input
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
          onBlur={() => saveId(clientId)}
          placeholder="1234…apps.googleusercontent.com"
          autoComplete="off"
          spellCheck={false}
        />
      </Field>
      {clientId.trim() && !/\.apps\.googleusercontent\.com$/.test(clientId.trim()) && (
        <p className="text-xs text-amber-400">Isso não parece um client ID do Google (deveria terminar em .apps.googleusercontent.com).</p>
      )}
      <div className="flex gap-2">
        <Button
          variant={connected ? 'secondary' : 'primary'}
          className="flex-1"
          disabled={!clientId.trim()}
          onClick={async () => {
            await saveId(clientId);
            startDriveAuth(clientId, 'connect');
          }}
        >
          {connected ? 'Reconectar' : 'Conectar Google Drive'}
        </Button>
        {connected && (
          <Button
            onClick={() => {
              driveDisconnect();
              force((n) => n + 1);
            }}
          >
            Desconectar
          </Button>
        )}
      </div>
      {s.googleClientId && <BackupButton label="Fazer backup no Google Drive agora" />}
      <p className="text-xs text-muted">
        {connected ? 'Conectado.' : s.googleClientId ? 'Não conectado agora. O próximo backup passa pelo Google antes.' : ''}{' '}
        Último backup no Drive: {s.lastDriveBackupAt ? new Date(s.lastDriveBackupAt).toLocaleString('pt-BR') : 'nunca'}. O login no Google dura cerca de uma hora;
        depois disso, o backup passa pelo Google de novo (um pulo rápido, já que você autorizou). O app guarda lá os 30 backups mais recentes.
      </p>
      {s.googleClientId && (
        <Toggle label="Backup automático no Drive (após os treinos e na primeira anotação do dia, quando conectado)" checked={s.driveAutoBackup} onChange={(v) => updateSettings({ driveAutoBackup: v })} />
      )}
    </Section>
  );
}

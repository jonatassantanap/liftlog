import { disconnect as driveDisconnect, redirectUri as driveRedirectUri, startAuth as startDriveAuth, validToken } from '../lib/googleDrive';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { exportHistoryCsv, listImports, recomputePRs, undoImport } from '../lib/historyStore';
import { downloadText } from '../lib/programExport';
import { Download, Eye, EyeOff, HardDrive, Plus, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, Card, Field, IconButton, Input, NumberInput, PageHeader, Select, cx } from '../components/ui';
import { downloadBackup, importBackup } from '../db/backup';
import { db, updateSettings } from '../db/db';
import { useSettings } from '../db/hooks';
import type { Settings, WarmupTemplate, WeightUnit } from '../db/types';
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
    });
  });
}

const LB_PLATES = [45, 35, 25, 10, 5, 2.5].map((weight) => ({ weight, count: weight >= 25 ? 6 : 4 }));
const KG_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25].map((weight) => ({ weight, count: weight >= 20 ? 6 : 4 }));

export default function SettingsPage() {
  const s = useSettings();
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
      ? `Convert all ${logged} logged sets, bodyweights, bars and plates from ${s.unit} to ${unit}?\n\nCancel = just switch the label.`
      : `Switch to ${unit}? Bar weights will be converted and plates reset to a standard ${unit} set.`;
    if (confirm(msg)) {
      await convertAllWeights(s.unit, unit, s);
      if (!logged) await set({ plates: unit === 'lb' ? LB_PLATES : KG_PLATES });
    } else {
      await set({ unit });
    }
  };

  return (
    <>
      <PageHeader title="Settings" />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        <Section title="Training">
          <div className="grid grid-cols-2 gap-3">
            <Field group label="Units">
              <Segmented value={s.unit} options={['kg', 'lb']} onChange={(v) => changeUnit(v as WeightUnit)} />
            </Field>
            <Field group label="Intensity display">
              <Segmented value={s.intensityDisplay} options={['rpe', 'rir']} labels={['RPE', 'RIR']} onChange={(v) => set({ intensityDisplay: v as 'rpe' | 'rir' })} />
            </Field>
            <Field label="Default rest (sec)">
              <NumberInput value={s.defaultRestSec} step={15} min={0} onValue={(v) => set({ defaultRestSec: v ?? 0 })} className="h-11" />
            </Field>
            <Field label="e1RM formula">
              <Select value={s.e1rmFormula} onChange={(e) => set({ e1rmFormula: e.target.value as Settings['e1rmFormula'] })}>
                <option value="epley">Epley</option>
                <option value="brzycki">Brzycki</option>
              </Select>
            </Field>
          </div>
          <Field group label="PR baseline date" hint="PR badges only consider sets on/after this date. History is never deleted.">
            <div className="flex gap-2">
              <Input type="date" value={s.prBaselineDate ?? ''} onChange={(e) => changeBaseline(e.target.value || undefined)} />
              {s.prBaselineDate && (
                <Button onClick={() => changeBaseline(undefined)} aria-label="Clear baseline">
                  <X size={16} />
                </Button>
              )}
            </div>
          </Field>
          <div className="flex gap-4 text-sm">
            <Toggle label="Rest timer sound" checked={s.restTimerSound} onChange={(v) => set({ restTimerSound: v })} />
            <Toggle label="Vibrate" checked={s.restTimerVibrate} onChange={(v) => set({ restTimerVibrate: v })} />
          </div>
        </Section>

        <Section title="Barbells">
          {s.barbells.map((b) => (
            <div key={b.id} className="flex items-center gap-2">
              <input
                type="radio"
                name="defaultBar"
                checked={s.defaultBarbellId === b.id}
                onChange={() => set({ defaultBarbellId: b.id })}
                className="h-5 w-5 accent-lime-400"
                aria-label={`Default bar: ${b.name}`}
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
                label="Remove bar"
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
          <Button size="sm" onClick={() => set({ barbells: [...s.barbells, { id: uid(), name: 'New bar', weight: s.unit === 'kg' ? 20 : 45 }] })}>
            <Plus size={16} /> Add bar
          </Button>
          <p className="text-xs text-zinc-500">The selected bar is the default in the plate calculator.</p>
        </Section>

        <Section title="Plate inventory">
          <p className="text-xs text-muted">Total plates you own (both sides). The calculator only uses pairs.</p>
          <div className="grid grid-cols-[1fr_1fr_2.25rem] gap-2 text-[11px] font-semibold uppercase text-muted">
            <span>Weight ({s.unit})</span>
            <span>Count</span>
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
                <IconButton label="Remove plate" onClick={() => set({ plates: s.plates.filter((_, k) => k !== i) })}>
                  <Trash2 size={16} />
                </IconButton>
              </div>
            ))}
          <Button size="sm" onClick={() => set({ plates: [...s.plates, { weight: 0.5, count: 2 }] })}>
            <Plus size={16} /> Add plate
          </Button>
        </Section>

        <Section title="Warm-up templates">
          <p className="text-xs text-muted">Percent of the first working set's weight. 0% = empty bar.</p>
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
                  { id: uid(), name: 'New template', steps: [{ percent: 50, reps: 5 }, { percent: 75, reps: 3 }] },
                ],
              })
            }
          >
            <Plus size={16} /> Add template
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

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="space-y-3">
      <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-300">{title}</h2>
      {children}
    </Card>
  );
}

function Segmented({
  value,
  options,
  labels,
  onChange,
}: {
  value: string;
  options: string[];
  labels?: string[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex h-11 rounded-xl bg-bg p-1">
      {options.map((o, i) => (
        <button
          key={o}
          type="button"
          onClick={() => onChange(o)}
          className={cx('flex-1 rounded-lg text-sm font-bold', value === o ? 'bg-accent text-accent-ink' : 'text-zinc-400')}
        >
          {labels?.[i] ?? o}
        </button>
      ))}
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 accent-lime-400" />
      {label}
    </label>
  );
}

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
          {isDefault ? 'Default' : 'Set default'}
        </Button>
        <IconButton label="Delete template" disabled={!canDelete} onClick={onDelete}>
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
              aria-label="Percent"
            />
            <span className="text-xs text-muted">%×</span>
            <NumberInput
              value={st.reps}
              min={1}
              className="h-8 w-12"
              onValue={(v) => onChange({ ...t, steps: t.steps.map((x, k) => (k === i ? { ...x, reps: v ?? 1 } : x)) })}
              aria-label="Reps"
            />
            <IconButton label="Remove step" className="h-7 w-7" onClick={() => onChange({ ...t, steps: t.steps.filter((_, k) => k !== i) })}>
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
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (recommended)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (cheaper)' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (cheapest)' },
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
    <Section title="AI assistant (Claude)">
      <p className="text-xs text-muted">
        Optional. Lets LiftLog read spreadsheets and messy text by itself, without copy-pasting into a chat. Get a key at <b>console.anthropic.com</b> → API keys (you pay Anthropic per
        use, usually cents). The key is stored only on this device, sent only to Anthropic, and left out of backups by default.
      </p>
      <Field group label="API key">
        <div className="flex gap-2">
          <Input
            type={show ? 'text' : 'password'}
            value={s.ai.apiKey}
            onChange={(e) => setAI({ apiKey: e.target.value.trim() })}
            placeholder="sk-ant-…"
            autoComplete="off"
            spellCheck={false}
          />
          <IconButton label={show ? 'Hide key' : 'Show key'} className="h-11 w-11" onClick={() => setShow((v) => !v)}>
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </IconButton>
        </div>
      </Field>
      <Field label="Model">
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
            setTest({ ok: true, msg: `Connected: ${await testConnection(s.ai)}` });
          } catch (e) {
            const { aiErrorMessage } = await import('../lib/ai');
            setTest({ ok: false, msg: await aiErrorMessage(e) });
          } finally {
            setTesting(false);
          }
        }}
      >
        {testing ? 'Testing…' : 'Test key'}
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
      if (e.usage != null) setUsage(`${(e.usage / 1024 / 1024).toFixed(1)} MB used`);
    });
  }, []);

  const onExport = async () => {
    setBusy(true);
    try {
      await downloadBackup({ includePhotos, stripApiKey: !includeKey });
      setMsg('Backup downloaded.');
    } catch (e) {
      setMsg(`Export failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const onImport = async (file: File) => {
    if (!confirm('Importing REPLACES all data on this device with the backup. Continue?')) return;
    setBusy(true);
    try {
      const json = JSON.parse(await file.text());
      const { counts } = await importBackup(json);
      setMsg(`Imported: ${counts.programs} programs, ${counts.workouts} workouts, ${counts.setLogs} sets, ${counts.exercises} exercises.`);
    } catch (e) {
      setMsg(`Import failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <Section title="Data & backup">
      <div className="grid grid-cols-2 gap-2">
        <Button variant="primary" disabled={busy} onClick={onExport}>
          <Download size={18} /> Back up now
        </Button>
        <Button disabled={busy} onClick={() => fileRef.current?.click()}>
          <Upload size={18} /> Import JSON
        </Button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])}
      />
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        <Toggle label="Include photos" checked={includePhotos} onChange={setIncludePhotos} />
        <Toggle label="Include API key" checked={includeKey} onChange={setIncludeKey} />
        <Toggle label="Offer a backup after each workout" checked={s.backupAfterWorkout} onChange={(v) => updateSettings({ backupAfterWorkout: v })} />
      </div>
      <p className="text-xs text-muted">
        Last backup: {s.lastBackupAt ? new Date(s.lastBackupAt).toLocaleString() : 'never'}. On iPhone, choose <b>Save to Files → iCloud Drive</b> so the
        copy survives losing the phone. To restore on a new phone, install LiftLog and use Import JSON.
      </p>
      {msg && <p className="text-sm text-accent">{msg}</p>}
      <div className="flex items-center gap-2 rounded-xl bg-bg p-3 text-xs text-muted">
        <HardDrive size={16} className="shrink-0" />
        <span className="flex-1">
          {persisted ? 'Persistent storage granted — the browser will not evict your data.' : 'Storage may be cleared by the browser under pressure.'}
          {usage && ` ${usage}.`}
        </span>
        {persisted === false && (
          <Button size="sm" onClick={() => navigator.storage.persist().then(setPersisted)}>
            Request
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
    <Section title="Workout history">
      <p className="text-xs text-muted">Bring years of workouts from another app (Strong, Hevy, spreadsheets…), or take yours elsewhere.</p>
      <div className="grid grid-cols-2 gap-2">
        <Link to="/history/import">
          <Button className="w-full">
            <Upload size={18} /> Import history
          </Button>
        </Link>
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              downloadText(`liftlog-history-${new Date().toISOString().slice(0, 10)}.csv`, await exportHistoryCsv(), 'text/csv');
            } finally {
              setBusy(false);
            }
          }}
        >
          <Download size={18} /> Export CSV
        </Button>
      </div>
      {!!imports?.length && (
        <ul className="divide-y divide-line/50 rounded-xl bg-bg">
          {imports.map((i) => (
            <li key={i.importId} className="flex items-center gap-2 p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{i.label}</p>
                <p className="text-xs text-muted">
                  {i.workouts} workouts · {new Date(i.from).toLocaleDateString()} – {new Date(i.to).toLocaleDateString()}
                </p>
              </div>
              <Button
                size="sm"
                variant="danger"
                disabled={busy}
                onClick={async () => {
                  if (!confirm(`Remove the ${i.workouts} workouts from this import? Workouts you logged in LiftLog are not affected.`)) return;
                  setBusy(true);
                  try {
                    await undoImport(i.importId);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Undo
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
        {ok ? 'Copied' : 'Copy'}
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
    <Section title="Google Drive backup">
      <p className="text-xs text-muted">
        Back up straight into a <b>LiftLog Backups</b> folder in your Google Drive, automatically after workouts when you're signed in.
        LiftLog can only see the files it creates there. Google needs a one-time setup (about 10 minutes) because every app that uses Drive
        needs its own "client ID".
      </p>
      <details className="rounded-xl bg-bg p-3 text-sm" open={!s.googleClientId}>
        <summary className="cursor-pointer font-semibold">One-time setup steps</summary>
        <ol className="mt-2 list-decimal space-y-2 pl-5 text-zinc-300">
          <li>
            On a computer (easier), open <b>console.cloud.google.com</b> and sign in with the Google account whose Drive you want to use.
            Create a project, e.g. "LiftLog".
          </li>
          <li>
            Search for <b>Google Drive API</b> and click <b>Enable</b>.
          </li>
          <li>
            Open <b>Google Auth Platform</b> (or "OAuth consent screen"). Fill in an app name (LiftLog) and your email. Audience: <b>External</b>,
            leave it in <b>Testing</b>, and add your own Gmail under <b>Test users</b>.
          </li>
          <li>
            Go to <b>Clients → Create client → Web application</b>. Add:
            <div className="mt-1 space-y-1">
              <span className="block text-xs text-muted">Authorized JavaScript origin:</span>
              <CopyValue value={origin} />
              <span className="block text-xs text-muted">Authorized redirect URI:</span>
              <CopyValue value={redirect} />
            </div>
          </li>
          <li>Create it, copy the <b>Client ID</b> (ends in .apps.googleusercontent.com) and paste it below.</li>
        </ol>
      </details>
      <Field label="Google client ID">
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
        <p className="text-xs text-amber-400">That doesn't look like a Google client ID (it should end in .apps.googleusercontent.com).</p>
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
          {connected ? 'Reconnect' : 'Connect Google Drive'}
        </Button>
        {connected && (
          <Button
            onClick={() => {
              driveDisconnect();
              force((n) => n + 1);
            }}
          >
            Disconnect
          </Button>
        )}
      </div>
      <p className="text-xs text-muted">
        {connected ? 'Signed in.' : s.googleClientId ? 'Not signed in right now. The next backup will ask Google first.' : ''}{' '}
        Last Drive backup: {s.lastDriveBackupAt ? new Date(s.lastDriveBackupAt).toLocaleString() : 'never'}. Google sign-ins last about an hour;
        after that a backup goes through Google again (a quick hop once you've allowed it). LiftLog keeps your 30 newest backups there.
      </p>
      {s.googleClientId && (
        <Toggle label="Back up to Drive automatically after workouts (when signed in)" checked={s.driveAutoBackup} onChange={(v) => updateSettings({ driveAutoBackup: v })} />
      )}
    </Section>
  );
}

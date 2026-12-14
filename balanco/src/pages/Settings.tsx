import { Download, Minus, Plus, RotateCcw, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Swatch } from '../components/MacroBar';
import { Button, Card, Field, NumInput, Toggle, cx } from '../components/ui';
import { downloadBackup, emptyData, parseBackup } from '../lib/data';
import { ACTIVITY_LEVELS, DEFAULT_TEF, KCAL_PER_G, MACRO_LABEL, activityKcal, mifflinStJeor } from '../lib/energy';
import { fmt, fmtSigned, parseNum, toField } from '../lib/format';
import { MACRO_KEYS, type ActivitySettings, type MacroKey, type Profile, type TefSettings } from '../lib/types';
import { useStore } from '../store';

/** Texto local para um número salvo: atualiza o dado a cada digitação válida, sem brigar com o cursor. */
function useNumField(value: number, commit: (n: number) => void, digits = 2, valid: (n: number) => boolean = () => true) {
  const [text, setText] = useState(toField(value, digits));
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) {
      last.current = value;
      setText(toField(value, digits));
    }
  }, [value, digits]);
  const onChange = (t: string) => {
    setText(t);
    const n = parseNum(t);
    if (n !== null && valid(n)) {
      last.current = n;
      commit(n);
    }
  };
  return [text, onChange] as const;
}

function BmrCard() {
  const { data, update } = useStore();
  const bmr = data.settings.bmr;
  const setBmr = (n: number) =>
    update((d) => ({ ...d, settings: { ...d.settings, bmr: Math.max(0, Math.min(10000, Math.round(n))), bmrConfigured: true } }));
  const [text, onText] = useNumField(bmr, setBmr, 0, (n) => n >= 0 && n <= 10000);

  const setProfile = (p: Partial<Profile>) => update((d) => ({ ...d, settings: { ...d.settings, profile: { ...d.settings.profile, ...p } } }));
  const prof = data.settings.profile;
  const [age, onAge] = useNumField(prof.age, (n) => setProfile({ age: n }), 0, (n) => n > 0 && n < 120);
  const [height, onHeight] = useNumField(prof.heightCm, (n) => setProfile({ heightCm: n }), 1, (n) => n > 0 && n < 260);
  const [weight, onWeight] = useNumField(prof.weightKg, (n) => setProfile({ weightKg: n }), 2, (n) => n > 0 && n < 400);
  const latestWeight = [...data.weights].sort((a, b) => b.date.localeCompare(a.date))[0];
  const suggestion = mifflinStJeor(prof);
  const [showFormula, setShowFormula] = useState(false);

  const steps = [-10, -5, -1, 1, 5, 10];

  return (
    <Card title="TMB – Taxa Metabólica Basal (ajuste manual)">
      <p className="mb-3 text-sm text-slate-600">
        Este valor é a base de todo o cálculo de gasto. O app <strong>nunca o altera sozinho</strong>.
      </p>
      <div className="flex flex-col items-center gap-3 rounded-2xl bg-slate-50 p-4">
        <label htmlFor="bmr" className="text-sm font-medium text-slate-600">
          kcal por dia
        </label>
        <input
          id="bmr"
          type="text"
          inputMode="numeric"
          value={text}
          onChange={(e) => onText(e.target.value.replace(/[^\d]/g, ''))}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={() => onText(String(bmr))}
          className="tabular w-48 rounded-2xl border border-slate-300 bg-white py-2 text-center text-4xl font-bold outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
          style={{ fontSize: '2.25rem' }}
        />
        <div className="grid w-full max-w-sm grid-cols-6 gap-1.5">
          {steps.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setBmr(bmr + s)}
              aria-label={`${s > 0 ? 'Aumentar' : 'Diminuir'} ${Math.abs(s)} kcal`}
              className={cx(
                'tabular flex h-11 items-center justify-center gap-0.5 rounded-xl border text-sm font-semibold active:scale-95',
                s < 0 ? 'border-slate-300 bg-white text-slate-700' : 'border-brand-600 bg-brand-50 text-brand-800',
              )}
            >
              {s < 0 ? <Minus className="size-3" /> : <Plus className="size-3" />}
              {Math.abs(s)}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4">
        <Button variant="ghost" className="w-full justify-between" onClick={() => setShowFormula(!showFormula)} aria-expanded={showFormula}>
          Calcular sugestão por fórmula (Mifflin-St Jeor)
          <span className="text-slate-400">{showFormula ? '▲' : '▼'}</span>
        </Button>
        {showFormula && (
          <div className="mt-3 space-y-3 rounded-2xl border border-slate-200 p-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Sexo" as="div" className="col-span-2">
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                  {(['M', 'F'] as const).map((sx) => (
                    <button
                      key={sx}
                      type="button"
                      aria-pressed={prof.sex === sx}
                      onClick={() => setProfile({ sex: sx })}
                      className={cx('rounded-lg py-1.5 text-sm', prof.sex === sx ? 'bg-white font-semibold shadow-sm' : 'text-slate-600')}
                    >
                      {sx === 'M' ? 'Masculino' : 'Feminino'}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Idade">
                <NumInput value={age} onChange={onAge} suffix="anos" />
              </Field>
              <Field label="Altura">
                <NumInput value={height} onChange={onHeight} suffix="cm" />
              </Field>
              <Field label="Peso">
                <NumInput value={weight} onChange={onWeight} suffix="kg" />
              </Field>
            </div>
            {latestWeight && latestWeight.weightKg !== prof.weightKg && (
              <Button className="w-full" onClick={() => setProfile({ weightKg: latestWeight.weightKg })}>
                Usar último peso registrado ({fmt(latestWeight.weightKg, 1)} kg)
              </Button>
            )}
            <div className="rounded-xl bg-slate-50 p-3 text-sm">
              {suggestion ? (
                <>
                  <div className="flex items-baseline justify-between">
                    <span>Sugestão da fórmula</span>
                    <span className="tabular text-lg font-bold">{fmt(suggestion)} kcal</span>
                  </div>
                  <div className="tabular text-xs text-slate-500">
                    Diferença para o seu TMB atual: {fmtSigned(suggestion - bmr)} kcal
                  </div>
                </>
              ) : (
                <span className="text-slate-500">Preencha idade, altura e peso.</span>
              )}
            </div>
            <Button
              variant="primary"
              className="w-full"
              disabled={!suggestion || suggestion === bmr}
              onClick={() => {
                if (suggestion && confirm(`Substituir o TMB atual (${fmt(bmr)} kcal) pela sugestão (${fmt(suggestion)} kcal)?`)) setBmr(suggestion);
              }}
            >
              Aplicar sugestão como TMB
            </Button>
            <p className="text-xs text-slate-500">É apenas uma referência. Depois de aplicar, continue calibrando com os botões acima.</p>
          </div>
        )}
      </div>
    </Card>
  );
}

function ActivityCard() {
  const { data, update } = useStore();
  const a = data.settings.activity;
  const set = (p: Partial<ActivitySettings>) => update((d) => ({ ...d, settings: { ...d.settings, activity: { ...d.settings.activity, ...p } } }));
  const [factor, onFactor] = useNumField(a.customFactor, (n) => set({ customFactor: n }), 3, (n) => n >= 1 && n <= 3);
  const [kcal, onKcal] = useNumField(a.customKcal, (n) => set({ customKcal: Math.round(n) }), 0, (n) => n >= 0 && n <= 10000);
  const extra = activityKcal(data.settings.bmr, a);

  return (
    <Card title="Atividade / Estilo de vida">
      <Toggle checked={a.enabled} onChange={(v) => set({ enabled: v })} label="Somar gasto do estilo de vida" description="Movimento do dia a dia fora dos exercícios lançados." />
      <div className={cx('mt-3 space-y-2', !a.enabled && 'pointer-events-none opacity-50')} aria-disabled={!a.enabled}>
        {ACTIVITY_LEVELS.map((l) => (
          <label key={l.id} className={cx('flex cursor-pointer items-center gap-3 rounded-xl border p-3', a.level === l.id ? 'border-brand-600 bg-brand-50' : 'border-slate-200')}>
            <input type="radio" name="activity" className="size-4 accent-brand-700" checked={a.level === l.id} onChange={() => set({ level: l.id })} />
            <span className="flex-1">
              <span className="block text-sm font-medium">
                {l.label} <span className="tabular text-slate-500">×{fmt(l.factor, 3)}</span>
              </span>
              <span className="block text-xs text-slate-500">{l.hint}</span>
            </span>
          </label>
        ))}
        <div className={cx('rounded-xl border p-3', a.level === 'custom' ? 'border-brand-600 bg-brand-50' : 'border-slate-200')}>
          <label className="flex cursor-pointer items-center gap-3">
            <input type="radio" name="activity" className="size-4 accent-brand-700" checked={a.level === 'custom'} onChange={() => set({ level: 'custom' })} />
            <span className="text-sm font-medium">Personalizado</span>
          </label>
          {a.level === 'custom' && (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-white p-1">
                {(['factor', 'kcal'] as const).map((m) => (
                  <button key={m} type="button" aria-pressed={a.customMode === m} onClick={() => set({ customMode: m })} className={cx('rounded-lg py-1.5 text-sm', a.customMode === m ? 'bg-slate-900 font-semibold text-white' : 'text-slate-600')}>
                    {m === 'factor' ? 'Fator (× TMB)' : 'Valor fixo (kcal)'}
                  </button>
                ))}
              </div>
              {a.customMode === 'factor' ? (
                <Field label="Fator de atividade" hint="Entre 1,0 e 3,0. O extra é TMB × (fator − 1).">
                  <NumInput value={factor} onChange={onFactor} suffix="×" />
                </Field>
              ) : (
                <Field label="Gasto extra por dia">
                  <NumInput value={kcal} onChange={onKcal} suffix="kcal" />
                </Field>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="mt-3 flex items-baseline justify-between rounded-xl bg-slate-50 p-3 text-sm">
        <span>Somado ao gasto diário</span>
        <span className="tabular font-semibold">+{fmt(extra)} kcal</span>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Dica: como o TEF e os exercícios são contados à parte, prefira um nível que represente só o seu dia a dia.
      </p>
    </Card>
  );
}

function TefPctField({ k, value, onCommit }: { k: MacroKey; value: number; onCommit: (n: number) => void }) {
  const [text, onText] = useNumField(value, onCommit, 1, (n) => n >= 0 && n <= 100);
  return (
    <Field
      label={
        <span className="flex items-center gap-1.5">
          <Swatch k={k} />
          {MACRO_LABEL[k]}
        </span>
      }
      hint={`${KCAL_PER_G[k]} kcal/g`}
    >
      <NumInput value={text} onChange={onText} suffix="%" />
    </Field>
  );
}

function TefCard() {
  const { data, update } = useStore();
  const t = data.settings.tef;
  const set = (p: Partial<TefSettings>) => update((d) => ({ ...d, settings: { ...d.settings, tef: { ...d.settings.tef, ...p } } }));
  const isDefault = MACRO_KEYS.every((k) => t[k] === DEFAULT_TEF[k]);
  return (
    <Card title="TEF dinâmico (efeito térmico da comida)">
      <Toggle checked={t.enabled} onChange={(v) => set({ enabled: v })} label="Calcular TEF pelos macros do dia" description="Atualiza na hora quando você lança, edita ou remove alimentos." />
      <div className={cx('mt-3 grid grid-cols-2 gap-3', !t.enabled && 'pointer-events-none opacity-50')}>
        {MACRO_KEYS.map((k) => (
          <TefPctField key={k} k={k} value={t[k]} onCommit={(n) => set({ [k]: n } as Partial<TefSettings>)} />
        ))}
      </div>
      <p className="mt-3 text-xs text-slate-500">
        TEF = gramas × kcal/g × %. Ex.: 150 g de proteína × 4 × {fmt(t.protein, 1)}% = {fmt(150 * 4 * (t.protein / 100))} kcal.
      </p>
      {!isDefault && (
        <Button variant="ghost" className="mt-2" onClick={() => set({ ...DEFAULT_TEF })}>
          <RotateCcw className="size-4" /> Restaurar padrões (25 / 8 / 2 / 15%)
        </Button>
      )}
    </Card>
  );
}

function DataCard() {
  const { data, update } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const imported = parseBackup(await file.text());
      const summary = `${imported.entries.length} lançamentos, ${imported.foods.length} alimentos, ${imported.exercises.length} exercícios e ${imported.weights.length} pesos`;
      if (!confirm(`Importar backup com ${summary}?\n\nIsto SUBSTITUI todos os dados atuais deste aparelho.`)) return;
      update(() => imported);
      setMsg({ ok: true, text: `Backup importado: ${summary}.` });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Não foi possível ler o arquivo.' });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const eraseAll = () => {
    if (!confirm('Apagar TODOS os dados deste aparelho? Faça um backup antes.')) return;
    if (!confirm('Tem certeza? Esta ação não pode ser desfeita.')) return;
    update(() => emptyData());
    setMsg({ ok: true, text: 'Todos os dados foram apagados.' });
  };

  return (
    <Card title="Backup dos dados">
      <p className="mb-3 text-sm text-slate-600">
        Tudo fica salvo automaticamente <strong>neste aparelho</strong> (funciona offline). Exporte um backup de vez em quando para não perder nada.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button variant="primary" onClick={() => downloadBackup(data)}>
          <Download className="size-4" /> Exportar backup (JSON)
        </Button>
        <Button onClick={() => fileRef.current?.click()}>
          <Upload className="size-4" /> Importar backup
        </Button>
      </div>
      <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
      <p className="tabular mt-3 text-xs text-slate-500">
        Neste aparelho: {data.entries.length} lançamentos · {data.foods.length} alimentos · {data.exercises.length} exercícios · {data.weights.length} pesos
      </p>
      {msg && (
        <p role="status" className={cx('mt-3 rounded-xl px-3 py-2 text-sm', msg.ok ? 'bg-brand-50 text-brand-800' : 'bg-red-50 text-red-700')}>
          {msg.text}
        </p>
      )}
      <Button variant="danger" className="mt-4" onClick={eraseAll}>
        Apagar todos os dados
      </Button>
    </Card>
  );
}

function InstallCard() {
  return (
    <Card title="Instalar como app">
      <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
        <li>
          <strong>iPhone (Safari):</strong> botão Compartilhar → “Adicionar à Tela de Início”.
        </li>
        <li>
          <strong>Android (Chrome):</strong> menu ⋮ → “Instalar app” (ou “Adicionar à tela inicial”).
        </li>
        <li>
          <strong>Computador (Chrome/Edge):</strong> ícone de instalar na barra de endereço.
        </li>
      </ul>
    </Card>
  );
}

export function Settings() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-4">
        <BmrCard />
        <TefCard />
      </div>
      <div className="space-y-4">
        <ActivityCard />
        <DataCard />
        <InstallCard />
      </div>
    </div>
  );
}


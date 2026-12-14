import { MACRO_LABEL } from '../lib/energy';
import { fmt } from '../lib/format';
import type { IntakeTotals } from '../lib/energy';
import { MACRO_KEYS, type MacroKey } from '../lib/types';

export const MACRO_COLOR: Record<MacroKey, string> = {
  protein: 'var(--color-protein)',
  carbs: 'var(--color-carbs)',
  fat: 'var(--color-fat)',
  alcohol: 'var(--color-alcohol)',
};

export function Swatch({ k }: { k: MacroKey }) {
  return <span aria-hidden className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: MACRO_COLOR[k] }} />;
}

/** Barra empilhada da distribuição calórica + legenda com gramas, kcal e %. */
export function MacroBreakdown({ intake }: { intake: IntakeTotals }) {
  const total = MACRO_KEYS.reduce((s, k) => s + intake.kcalByMacro[k], 0);
  const parts = MACRO_KEYS.filter((k) => intake.kcalByMacro[k] > 0);
  return (
    <div>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-slate-100" role="img" aria-label="Distribuição das calorias por macronutriente">
        {total > 0 &&
          parts.map((k) => (
            <div
              key={k}
              title={`${MACRO_LABEL[k]}: ${fmt(intake.pctByMacro[k])}%`}
              className="h-full first:rounded-l-full last:rounded-r-full"
              style={{ width: `${(intake.kcalByMacro[k] / total) * 100}%`, background: MACRO_COLOR[k] }}
            />
          ))}
      </div>
      <table className="mt-3 w-full text-sm">
        <thead className="sr-only">
          <tr>
            <th>Macronutriente</th>
            <th>Gramas</th>
            <th>kcal</th>
            <th>% das calorias</th>
          </tr>
        </thead>
        <tbody className="tabular">
          {MACRO_KEYS.map((k) => (
            <tr key={k} className="border-b border-slate-100 last:border-0">
              <td className="py-1.5">
                <span className="flex items-center gap-2">
                  <Swatch k={k} />
                  {MACRO_LABEL[k]}
                </span>
              </td>
              <td className="py-1.5 text-right font-medium">{fmt(intake.grams[k], 1)} g</td>
              <td className="py-1.5 text-right text-slate-500">{fmt(intake.kcalByMacro[k])} kcal</td>
              <td className="w-14 py-1.5 text-right text-slate-700">{fmt(intake.pctByMacro[k])}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

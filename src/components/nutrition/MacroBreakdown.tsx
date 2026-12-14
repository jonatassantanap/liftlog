import { MACRO_KEYS, MACRO_LABEL, type IntakeTotals, type MacroKey } from '../../lib/nutrition';
import { fmtNum } from '../../lib/num';

/** Categorical colours (validated for the dark surface #18181b, fixed order). */
export const MACRO_COLOR: Record<MacroKey, string> = { protein: '#338ced', carbs: '#e76624', fat: '#00a888', alcohol: '#d28e05' };

export function Swatch({ k }: { k: MacroKey }) {
  return <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: MACRO_COLOR[k] }} />;
}

/** Stacked bar of where the calories came from + table with grams, kcal and %. */
export function MacroBreakdown({ intake }: { intake: IntakeTotals }) {
  const total = MACRO_KEYS.reduce((s, k) => s + intake.kcalByMacro[k], 0);
  return (
    <div>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-surface-2" role="img" aria-label="Distribuição das calorias por macronutriente">
        {total > 0 &&
          MACRO_KEYS.filter((k) => intake.kcalByMacro[k] > 0).map((k) => (
            <div key={k} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${(intake.kcalByMacro[k] / total) * 100}%`, background: MACRO_COLOR[k] }} />
          ))}
      </div>
      <table className="mt-3 w-full text-sm tabular-nums">
        <thead className="sr-only">
          <tr>
            <th>Macronutriente</th>
            <th>Gramas</th>
            <th>kcal</th>
            <th>% das calorias</th>
          </tr>
        </thead>
        <tbody>
          {MACRO_KEYS.map((k) => (
            <tr key={k} className="border-b border-line/40 last:border-0">
              <td className="py-1.5">
                <span className="flex items-center gap-2">
                  <Swatch k={k} />
                  {MACRO_LABEL[k]}
                </span>
              </td>
              <td className="py-1.5 text-right font-semibold">{fmtNum(intake.grams[k], 1)} g</td>
              <td className="py-1.5 text-right text-muted">{fmtNum(intake.kcalByMacro[k])} kcal</td>
              <td className="w-14 py-1.5 text-right">{fmtNum(intake.pctByMacro[k])}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Number parsing/formatting shared by imports and nutrition inputs.

/** "102,5" → 102.5, "225 lbs" → 225, "" → undefined. */
export function parseNum(v: string | undefined): number | undefined {
  if (v == null) return undefined;
  let s = v.trim();
  if (!s) return undefined;
  if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // 1.234,5
  else if (/^-?\d+,\d{1,2}$/.test(s) || /^-?\d+,\d{4,}$/.test(s)) s = s.replace(',', '.'); // 102,5 (decimal comma; ",ddd" = thousands)
  const m = /-?\d+(\.\d+)?/.exec(s.replace(/(\d),(\d{3})\b/g, '$1$2'));
  return m ? Number(m[0]) : undefined;
}

const formatters = new Map<number, Intl.NumberFormat>();

/** pt-BR number: 1.234,5 (at most `digits` decimals, no trailing zeros). */
export function fmtNum(n: number, digits = 0): string {
  let f = formatters.get(digits);
  if (!f) formatters.set(digits, (f = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: digits })));
  const r = Math.round(n * 10 ** digits) / 10 ** digits;
  return f.format(r === 0 ? 0 : r);
}

/** Signed pt-BR number: +1,5 / −0,3 / 0. */
export function fmtSigned(n: number, digits = 0): string {
  const r = Math.round(n * 10 ** digits) / 10 ** digits;
  if (r === 0) return fmtNum(0, digits);
  return (r > 0 ? '+' : '−') + fmtNum(Math.abs(r), digits);
}

/** Value for a text input (decimal comma), '' for empty. */
export function toField(n: number | null | undefined, digits = 2): string {
  if (n == null || !Number.isFinite(n)) return '';
  return String(Math.round(n * 10 ** digits) / 10 ** digits).replace('.', ',');
}

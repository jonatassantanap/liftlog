/** Lê número digitado em PT-BR ou EN: "62,5", "62.5", "1.234,5", "1,234.5". Vazio/inválido → null. */
export function parseNum(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;
  let s = input.trim().replace(/\s/g, '');
  if (!s) return null;
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    // O último separador é o decimal.
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (hasComma) {
    s = s.replace(',', '.');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const nf = (digits: number) =>
  new Intl.NumberFormat('pt-BR', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
const cache = new Map<number, Intl.NumberFormat>();

export function fmt(n: number, digits = 0): string {
  const v = Object.is(Math.round(n * 10 ** digits) / 10 ** digits, -0) ? 0 : n;
  let f = cache.get(digits);
  if (!f) cache.set(digits, (f = nf(digits)));
  return f.format(v);
}

export function fmtSigned(n: number, digits = 0): string {
  const r = Math.round(n * 10 ** digits) / 10 ** digits;
  if (r === 0) return fmt(0, digits);
  return (r > 0 ? '+' : '−') + fmt(Math.abs(r), digits);
}

/** Valor para preencher um campo de texto numérico (vírgula decimal). */
export function toField(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '';
  const r = Math.round(n * 10 ** digits) / 10 ** digits;
  return String(r).replace('.', ',');
}

const pad = (n: number) => String(n).padStart(2, '0');

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function today(): string {
  return toISODate(new Date());
}

export function parseISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(s: string, days: number): string {
  const d = parseISODate(s);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function isValidISODate(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(parseISODate(s).getTime());
}

/** "seg., 14 de dez." */
export function formatLong(s: string): string {
  return parseISODate(s).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' });
}

/** "14/12/2026" */
export function formatShort(s: string): string {
  return parseISODate(s).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** "14/12" */
export function formatDayMonth(s: string): string {
  return parseISODate(s).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

export function relativeLabel(s: string): string | null {
  const t = today();
  if (s === t) return 'Hoje';
  if (s === addDays(t, -1)) return 'Ontem';
  if (s === addDays(t, 1)) return 'Amanhã';
  return null;
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

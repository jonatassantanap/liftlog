import { isoDate, parseIsoDate } from '../../lib/stats';

export function addDays(date: string, n: number): string {
  const d = new Date(parseIsoDate(date));
  d.setDate(d.getDate() + n);
  return isoDate(d.getTime());
}

/** "seg., 14 de dez." */
export const fmtDay = (date: string) => new Date(parseIsoDate(date)).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' });

export function relativeDay(date: string): string | null {
  const t = isoDate(Date.now());
  if (date === t) return 'Hoje';
  if (date === addDays(t, -1)) return 'Ontem';
  if (date === addDays(t, 1)) return 'Amanhã';
  return null;
}

/** [start, end) epoch ms of a local calendar day. */
export function dayRange(date: string): [number, number] {
  const start = parseIsoDate(date);
  return [start, parseIsoDate(addDays(date, 1))];
}

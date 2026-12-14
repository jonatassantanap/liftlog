/** Reject if `p` hasn't settled within `ms` (the work itself may still finish later). */
export function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(message)), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    );
  });
}

export const BUSY_STORAGE_MSG =
  'O armazenamento do app parece ocupado. Normalmente isso acontece quando o app está aberto em outra janela ou aba. Feche todas as janelas do app (inclusive nos apps recentes), abra de novo e tente outra vez.';

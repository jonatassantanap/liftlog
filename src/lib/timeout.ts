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
  "LiftLog's storage seems busy. This usually means LiftLog is also open in another window or browser tab. Close every LiftLog window (including in your recent apps), reopen it, and try again.";

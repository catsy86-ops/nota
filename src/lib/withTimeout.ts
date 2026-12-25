/** Obietnica z limitem czasu. Zablokowane IndexedDB nie zgłasza błędu, tylko milczy — bez limitu ekran czekałby bez końca. */
export function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); });
  return Promise.race([p, limit]).finally(() => clearTimeout(timer));
}

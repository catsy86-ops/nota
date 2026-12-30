/**
 * Prośba „pokaż historię tej osoby” — z palety poleceń do Długów. Widok bywa dopiero ładowany (leniwy moduł), więc
 * prośba czeka, aż ktoś ją odbierze. W pamięci, nie w adresie: nazwa osoby nie trafia do historii przeglądarki.
 */
let pending: string | null = null;
const listeners = new Set<() => void>();

/** `key` — klucz osoby (`personKey`). */
export function requestDebtPerson(key: string): void {
  pending = key;
  listeners.forEach((l) => l());
}

/** Odbiera oczekującą prośbę (raz). */
export function takeDebtPerson(): string | null {
  const key = pending;
  pending = null;
  return key;
}

export function subscribeDebtPerson(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

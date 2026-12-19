import * as Y from "yjs";

/**
 * Edycja `Y.Text` względem **bazy**, którą widział edytor, a nie względem
 * bieżącego stanu CRDT.
 *
 * Stary `applyTextDiff` liczył diff od `ytext.toString()`. Jeśli w trakcie
 * edycji peer dopisał zdanie, szkic go nie zawierał, więc diff uznawał to
 * zdanie za „usunięte lokalnie” i kasował je. Tu zamiast indeksów trzymamy
 * tożsamości znaków (`client`/`clock` Yjs) z chwili, gdy edytor dostał tekst:
 * lokalnie usunięte są tylko te znaki, które użytkownik faktycznie widział
 * i skasował, a wstawka trafia obok znaku, za którym ją napisał — niezależnie
 * od tego, co peer w międzyczasie wstawił gdzie indziej.
 */

interface CharId { client: number; clock: number }

export interface TextBase {
  /** Tekst, który edytor uważa za punkt wyjścia. */
  text: string;
  /** Tożsamość każdego znaku `text` (ta sama długość). */
  ids: CharId[];
}

function key(id: CharId): string {
  return `${id.client}:${id.clock}`;
}

/** Widoczne znaki `Y.Text` razem z ich tożsamościami. */
function readChars(ytext: Y.Text): CharId[] {
  const ids: CharId[] = [];
  for (let item = ytext._start; item; item = item.right) {
    if (item.deleted || !item.countable) continue;
    for (let k = 0; k < item.length; k++) ids.push({ client: item.id.client, clock: item.id.clock + k });
  }
  return ids;
}

/**
 * Zakres, którym różnią się `prev` i `next`: wspólny początek do `start`, wspólny koniec od `endPrev`
 * (w `prev`) i `endNext` (w `next`). Granice nie wypadają w środku pary zastępczej UTF-16 — Yjs przy
 * rozcięciu pary zamienia obie połówki na U+FFFD, więc zamiana 😀 na 😁 (ta sama pierwsza połówka)
 * psułaby znak.
 */
function changedRange(prev: string, next: string): { start: number; endPrev: number; endNext: number } {
  let start = 0;
  const maxStart = Math.min(prev.length, next.length);
  while (start < maxStart && prev[start] === next[start]) start++;
  if (start > 0 && isHighSurrogate(prev.charCodeAt(start - 1))) start--;
  let endPrev = prev.length;
  let endNext = next.length;
  while (endPrev > start && endNext > start && prev[endPrev - 1] === next[endNext - 1]) {
    endPrev--; endNext--;
  }
  if (endPrev < prev.length && isLowSurrogate(prev.charCodeAt(endPrev))) { endPrev++; endNext++; }
  return { start, endPrev, endNext };
}

function isHighSurrogate(code: number): boolean { return code >= 0xd800 && code <= 0xdbff; }
function isLowSurrogate(code: number): boolean { return code >= 0xdc00 && code <= 0xdfff; }

export function captureTextBase(ytext: Y.Text): TextBase {
  return { text: ytext.toString(), ids: readChars(ytext) };
}

/**
 * Nakłada zmianę `base.text → next` na `ytext` i zwraca nową bazę — w linii
 * lokalnej (czyli dla tekstu `next`), gotową na kolejny zapis tej samej sesji.
 * Musi być wołane wewnątrz transakcji dokumentu.
 */
export function applyTextEdit(ytext: Y.Text, base: TextBase, next: string): TextBase {
  const prev = base.text;
  if (prev === next) return base;

  const { start, endPrev, endNext } = changedRange(prev, next);
  const inserted = next.slice(start, endNext);

  const current = readChars(ytext);
  const indexOf = new Map(current.map((id, i) => [key(id), i]));

  // Punkt wstawienia: za ostatnim widzianym znakiem przed zmianą, który
  // nadal istnieje; jeśli żaden nie istnieje — przed pierwszym za zmianą.
  let at = -1;
  for (let i = start - 1; i >= 0 && at < 0; i--) {
    const idx = indexOf.get(key(base.ids[i]));
    if (idx !== undefined) at = idx + 1;
  }
  if (at < 0) {
    for (let i = endPrev; i < prev.length && at < 0; i++) {
      const idx = indexOf.get(key(base.ids[i]));
      if (idx !== undefined) at = idx;
    }
  }
  if (at < 0) at = start === 0 ? 0 : current.length;

  // Kasujemy tylko znaki, które użytkownik widział i usunął. To, co peer
  // wstawił w środek tego zakresu, zostaje.
  const toDelete = base.ids.slice(start, endPrev)
    .map((id) => indexOf.get(key(id)))
    .filter((i): i is number => i !== undefined)
    .sort((a, b) => b - a);
  for (const idx of toDelete) {
    ytext.delete(idx, 1);
    if (idx < at) at--;
  }

  if (inserted) ytext.insert(at, inserted);

  const after = readChars(ytext);
  const insertedIds = after.slice(at, at + inserted.length);
  return {
    text: next,
    ids: [...base.ids.slice(0, start), ...insertedIds, ...base.ids.slice(endPrev)],
  };
}

/**
 * Przenosi pozycję (np. karetkę) z tekstu `from` na tekst `to` po
 * tożsamościach znaków: karetka zostaje za tym samym znakiem, za którym
 * stała, nawet jeśli peer wstawił albo usunął coś przed nią. Gdy tamten
 * znak zniknął, cofa się do najbliższego wcześniejszego, który przetrwał.
 */
export function mapOffset(from: TextBase, offset: number, to: TextBase): number {
  const indexOf = new Map(to.ids.map((id, i) => [key(id), i]));
  for (let i = Math.min(offset, from.ids.length) - 1; i >= 0; i--) {
    const idx = indexOf.get(key(from.ids[i]));
    if (idx !== undefined) return idx + 1;
  }
  return 0;
}

export interface TextSplice { at: number; remove: number; insert: string }

/**
 * Początek zakresu `[start, end)` tekstu `prev` w tekście `current` po zmianach poza tym zakresem: zmiana tylko za nim
 * zostawia go w miejscu, zmiana tylko przed nim liczy go od końca tekstu. `null` — zmieniono sam zakres albo nie da się
 * go jednoznacznie odnaleźć. Gdy zmiana pasuje do obu odczytów, wygrywa „za zakresem”.
 */
export function rebaseOffset(prev: string, current: string, start: number, end: number): number | null {
  if (current === prev || current.startsWith(prev.slice(0, end))) return start;
  const tail = prev.slice(start);
  return current.endsWith(tail) ? current.length - tail.length : null;
}

/**
 * Zmiana `prev → next` jako jedno wycięcie i wstawka, przeniesiona na tekst `current` (to, co jest teraz
 * w dokumencie). Dla zapisów bez zamontowanego edytora i bez bazy znaków: do `Y.Text` trafia tylko
 * zmieniony zakres, więc tekst dopisany przez peera poza nim zostaje, a reszta znaków zachowuje tożsamość.
 * `null`, gdy peer zmienił sam zakres albo nie da się go jednoznacznie odnaleźć — wtedy wołający
 * odświeża widok i nic nie zapisuje. Brak zmiany daje wycięcie zerowe z pustą wstawką.
 */
export function rebaseSplice(prev: string, next: string, current: string): TextSplice | null {
  const { start, endPrev, endNext } = changedRange(prev, next);
  const removed = prev.slice(start, endPrev);
  const insert = next.slice(start, endNext);
  // Peer pisał za zakresem — zakres stoi, gdzie był; przed zakresem — liczymy go od końca tekstu.
  const at = rebaseOffset(prev, current, start, endPrev);
  return at === null ? null : { at, remove: removed.length, insert };
}

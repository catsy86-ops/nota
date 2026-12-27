/**
 * Fragmenty trwającego nagrania głosowego na dysku. System może ubić aplikację w trakcie nagrywania, a całe nagranie
 * było dotąd tylko w pamięci. Ładowane leniwie, razem z nagrywaniem albo z odzyskiwaniem.
 *
 * Baza `IDB.voiceFragments`, jeden rodzaj wiersza: klucz `<id nagrania>/<numer>`, wartość `VoiceFragment`. Poza kopią
 * i synchronizacją. Nagrania z notatek prywatnych nie istnieją (panel załączników jest wtedy ukryty) — gdyby powstały,
 * nie wolno ich tu zapisywać: bajty leżą na dysku jawnie.
 *
 * Nagranie trwające trzyma blokadę Web Locks o nazwie z jego `id`. Przeglądarka oddaje ją po zamknięciu karty, więc
 * wolna blokada = nagranie porzucone. Bez Web Locks decyduje wiek ostatniego fragmentu.
 */
import { createStore, delMany, entries, get, keys, set, type UseStore } from "idb-keyval";
import { readFileBuffer } from "@/lib/attachments";
import { logDiag } from "@/lib/diagnostics";
import { IDB } from "@/lib/storage/names";
import { holdTabRole, withLockIfFree } from "@/lib/tabLock";
import { clearVoicePending, markVoicePending } from "@/lib/voicePendingMark";

interface VoiceFragment {
  bytes: ArrayBuffer;
  type: string;
  /** Początek nagrania. */
  startedAt: number;
  /** Chwila nagrania fragmentu. */
  at: number;
}

export interface AbandonedRecording {
  id: string;
  startedAt: number;
  durationMs: number;
}

/** Bez Web Locks: tyle ciszy, zanim nagranie uznamy za porzucone (fragmenty przychodzą co sekundę). */
export const STALE_WITHOUT_LOCKS_MS = 60_000;

/** Najdłuższe czekanie na zapis fragmentów: przeglądarka z zablokowaną pamięcią może nigdy nie oddać blokady. */
const SETTLE_MS = 5_000;

let db: UseStore | null = null;
const store = () => (db ??= createStore(IDB.voiceFragments, "fragments"));
/** Nagrania tej karty: Web Locks może nie być, a własnego nagrania nigdy nie proponujemy do odzyskania. */
const live = new Set<string>();

const lockName = (id: string) => `notatnik-nagranie-${id}`;
const fragmentKey = (id: string, n: number) => `${id}/${String(n).padStart(6, "0")}`;
const idOf = (key: IDBValidKey) => String(key).split("/")[0];

export interface FragmentWriter {
  push: (chunk: Blob, type: string) => void;
  /** Nagranie zapisane albo puste: usuwa jego fragmenty. */
  discard: () => Promise<void>;
  /** Czy całe nagranie jest na dysku — czeka na fragmenty w drodze. */
  kept: () => Promise<boolean>;
  /** Kończy bez usuwania: fragmenty zostają do odzyskania. */
  release: () => void;
}

/** Zapis w tle, po kolei. Nigdy nie rzuca: awaria bazy odbiera tylko ochronę, nie nagranie. */
export function openFragmentWriter(startedAt: Date): FragmentWriter {
  const id = crypto.randomUUID();
  live.add(id);
  let next = 0;
  let broken = false;
  let closed = false;
  let unlock = () => {};
  // Najpierw blokada, potem pierwszy fragment: inna karta nie zobaczy wierszy bez właściciela.
  let chain: Promise<void> = new Promise((resolve) => { unlock = holdTabRole(lockName(id), resolve); });
  /** `false` = zapis nie skończył się na czas; dalej liczymy, że fragmentów nie ma. */
  const settled = () => new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => { broken = true; resolve(false); }, SETTLE_MS);
    void chain.then(() => { clearTimeout(timer); resolve(true); });
  });
  const release = () => { closed = true; live.delete(id); unlock(); };

  return {
    push(chunk, type) {
      if (broken || closed) return;
      const key = fragmentKey(id, next++);
      const at = Date.now();
      chain = chain.then(async () => {
        if (broken || closed) return;
        const row: VoiceFragment = { bytes: await readFileBuffer(chunk), type, startedAt: startedAt.getTime(), at };
        // Przy każdym fragmencie: inna karta, kończąc swoje nagranie, mogła znacznik zdjąć.
        markVoicePending();
        await set(key, row, store());
      }).catch((err) => {
        // Dziura w środku psuje plik, a początek bez końca da się odtworzyć — po pierwszym błędzie już nie piszemy.
        broken = true;
        logDiag("warn", "voice", "fragment nagrania niezapisany — dalej bez ochrony", err);
      });
    },
    async kept() {
      return next > 0 && (await settled()) && !broken;
    },
    async discard() {
      closed = true;
      try {
        if (next > 0 && (await settled())) await removeRows(id);
      } catch (err) {
        logDiag("warn", "voice", "nie usunięto fragmentów nagrania", err);
      } finally {
        release();
      }
    },
    release,
  };
}

async function removeRows(id: string): Promise<void> {
  const all = await keys(store());
  const own = all.filter((k) => idOf(k) === id);
  await delMany(own, store());
  if (own.length === all.length) clearVoicePending();
}

function isFragment(v: unknown): v is VoiceFragment {
  const o = v as Partial<VoiceFragment> | null;
  // Bez `instanceof ArrayBuffer`: w testach (jsdom) baza oddaje bufor z innego świata.
  return !!o && typeof o.bytes?.byteLength === "number" && typeof o.type === "string" && Number.isFinite(o.startedAt) && Number.isFinite(o.at);
}

/** Fragmenty nagrania od pierwszego do pierwszej dziury. */
function playable(rows: Map<string, unknown>, id: string): VoiceFragment[] {
  const out: VoiceFragment[] = [];
  for (;;) {
    const row = rows.get(fragmentKey(id, out.length));
    if (!isFragment(row)) return out;
    out.push(row);
  }
}

const readRows = async () => new Map((await entries(store())).map(([k, v]) => [String(k), v as unknown]));

/** Czy nikt już nie nagrywa. Pierwszy fragment sprawdzany pod blokadą: inna karta mogła właśnie skończyć i posprzątać. */
async function isAbandoned(id: string, lastAt: number): Promise<boolean> {
  if (live.has(id)) return false;
  if (!navigator.locks?.request) {
    const age = Date.now() - lastAt;
    // Wiek ujemny (przestawiony zegar) nie znaczy „świeże”.
    return age < 0 || age > STALE_WITHOUT_LOCKS_MS;
  }
  return (await withLockIfFree(lockName(id), async () => (await get(fragmentKey(id, 0), store())) !== undefined)) === true;
}

/** Nagrania do odzyskania, od najstarszego. `busy` = są też fragmenty nagrania, które (jeszcze) trwa — sprawdź później. */
export async function findAbandonedRecordings(): Promise<{ recordings: AbandonedRecording[]; busy: boolean }> {
  const rows = await readRows();
  if (rows.size === 0) { clearVoicePending(); return { recordings: [], busy: false }; }
  const recordings: AbandonedRecording[] = [];
  let busy = false;
  for (const id of new Set([...rows.keys()].map(idOf))) {
    const parts = playable(rows, id);
    const last = parts.at(-1);
    // Wiersze nie do odczytania (np. z nowszej wersji) zostają na dysku nietknięte.
    if (!last) continue;
    if (await isAbandoned(id, last.at)) recordings.push({ id, startedAt: last.startedAt, durationMs: Math.max(0, last.at - last.startedAt) });
    else busy = true;
  }
  return { recordings: recordings.sort((a, b) => a.startedAt - b.startedAt), busy };
}

/** Nagranie złożone z fragmentów; `null` = już go nie ma (zachowane albo usunięte w innej karcie). */
export async function readAbandonedRecording(id: string): Promise<Blob | null> {
  const parts = playable(await readRows(), id);
  if (parts.length === 0) return null;
  return new Blob(parts.map((p) => p.bytes), { type: parts[0].type.split(";")[0] || "audio/webm" });
}

/** Praca na porzuconym nagraniu w jednej karcie naraz; `null` = zajmuje się nim inna. */
export const withRecording = <T>(id: string, fn: () => Promise<T>): Promise<T | null> => withLockIfFree(lockName(id), fn);

/** Usuwa fragmenty nagrania. Wołać pod `withRecording`. */
export const removeRecording = removeRows;

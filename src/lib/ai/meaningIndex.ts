import type { Note } from "@/lib/types/note";
import { MODEL_TAG } from "@/lib/ai/model";
import { notePassages, type NotePassages } from "@/lib/ai/passages";
import { confidentHits, type Scored } from "@/lib/ai/vectors";
import { createRpcClient, workerTransport, type RpcClient, type RpcTransport } from "@/workers/rpc";
import type { EmbedHandlers } from "@/workers/embedHandlers";

/**
 * Faza 9: silnik znaczeniowy po stronie strony. Trzyma odciski notatek w indeksie Workera, w wolnych chwilach
 * (`requestIdleCallback`) wysyła zmienione notatki małymi porcjami i odpowiada na zapytania z pamięci podręcznej
 * (wynik dochodzi asynchronicznie — `subscribeMeaningQueries` przelicza listę, jak w `noteSearchEngine.ts`).
 * Ładowany leniwie, tylko przy włączonej fladze i pobranym modelu.
 */

export type MeaningPhase = "off" | "loading" | "indexing" | "ready" | "error";

export interface MeaningStatus {
  phase: MeaningPhase;
  /** Notatek w indeksie / wszystkich do zindeksowania. */
  done: number;
  total: number;
  /** Średni czas osadzenia jednego fragmentu (ms) z pierwszych porcji — miara „słabego telefonu”. */
  msPerPassage: number | null;
  error?: string;
}

/** Powyżej tego czasu na fragment Ustawienia proponują wyłączenie (indeks 1000 notatek liczyłby się godzinami). */
export const SLOW_MS_PER_PASSAGE = 1500;
/** Notatek w jednej porcji do Workera: zapytanie czeka najwyżej na jedną porcję. */
const BATCH_NOTES = 4;
const QUERY_K = 20;
const QUERY_CACHE = 40;

let client: RpcClient<EmbedHandlers> | null = null;
let openTransport: () => RpcTransport = () =>
  workerTransport(new Worker(new URL("../../workers/embed.worker.ts", import.meta.url), { type: "module" }));

let status: MeaningStatus = { phase: "off", done: 0, total: 0, msPerPassage: null };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
/** Osobno: wyszukiwarka przelicza listę tylko po nowym wyniku zapytania, nie po każdej porcji indeksu. */
const queryListeners = new Set<() => void>();
const emitQuery = () => queryListeners.forEach((l) => l());
/** Numer uruchomienia: wyniki z poprzedniego (po `stopMeaning`) są ignorowane. */
let epoch = 0;
const setStatus = (s: Partial<MeaningStatus>) => {
  // Bez powiadomienia, gdy nic się nie zmieniło (np. edycja notatki, która już czeka w kolejce).
  if ((Object.keys(s) as (keyof MeaningStatus)[]).every((k) => status[k] === s[k])) return;
  status = { ...status, ...s };
  emit();
};

/** id → odcisk tego, co jest w indeksie Workera. */
const known = new Map<string, string>();
/** Notatki do osadzenia, od ostatnio zmienionych. */
let queue: NotePassages[] = [];
/** Bieżący zestaw notatek do indeksu (id → fragmenty) i czas zmiany każdej (kolejność kolejki). */
let wanted = new Map<string, NotePassages>();
let changedAt = new Map<string, number>();
const passCache = new WeakMap<Note, NotePassages | null>();
let started = false;
/** Model wczytany i odciski znane — dopiero wtedy liczymy różnice i kolejkę. */
let live = false;
/** Epoka, dla której działa pętla `pump` (-1 = żadna) — pętla z poprzedniego uruchomienia nie blokuje nowej. */
let pumpingEpoch = -1;
/** Notatki z porcji wysłanej do Workera (id → odcisk): nie wracają do kolejki i nie liczą się jako gotowe. */
const inFlight = new Map<string, string>();
let samples: number[] = [];

/** Zapytanie → id pewnych trafień (już po `confidentHits`). */
const queries = new Map<string, string[]>();
const pendingQueries = new Set<string>();

function rpc(): RpcClient<EmbedHandlers> {
  // Bez zamykania przy bezczynności: model to ~120 MB do wczytania od nowa. Zamyka go `stopMeaning`.
  client ??= createRpcClient<EmbedHandlers>(openTransport);
  return client;
}

/** Podmiana transportu w testach (para kanałów z `serveRpc`). */
export function setEmbedTransport(open: () => RpcTransport): void {
  client?.dispose();
  client = null;
  openTransport = open;
}

export function meaningStatus(): MeaningStatus { return status; }
export function subscribeMeaning(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}
/** Dla wyszukiwarki (`setMeaningRanker`): powiadomienie tylko o nowym wyniku zapytania. */
export function subscribeMeaningQueries(cb: () => void): () => void {
  queryListeners.add(cb);
  return () => { queryListeners.delete(cb); };
}

function idle(fn: () => void): void {
  if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") window.requestIdleCallback(fn, { timeout: 2000 });
  else setTimeout(fn, 0);
}

function passagesOf(n: Note): NotePassages | null {
  let p = passCache.get(n);
  if (p === undefined) { p = notePassages(n, MODEL_TAG); passCache.set(n, p); }
  return p;
}

/** Wczytuje model w Workerze. Rzuca, gdy modelu nie ma albo się nie uruchomi. */
export async function startMeaning(): Promise<void> {
  if (started) return;
  started = true;
  const my = ++epoch;
  setStatus({ phase: "loading", error: undefined });
  try {
    const fps = await rpc().call("init");
    if (my !== epoch) return;
    known.clear();
    for (const [id, fp] of fps) known.set(id, fp);
    live = true;
    reconcile();
  } catch (e) {
    if (my !== epoch) return;
    started = false;
    setStatus({ phase: "error", error: e instanceof Error ? e.message : String(e) });
    throw e;
  }
}

export function stopMeaning(): void {
  epoch++;
  started = false;
  live = false;
  client?.dispose();
  client = null;
  queue = [];
  inFlight.clear();
  known.clear();
  queries.clear();
  pendingQueries.clear();
  samples = [];
  setStatus({ phase: "off", done: 0, total: 0, msPerPassage: null, error: undefined });
}

/**
 * Doprowadza indeks do stanu `notes`: notatki prywatne i z kosza wypadają, zmienione trafiają do kolejki.
 * Usunięcia idą od razu (prywatność), osadzanie — w wolnych chwilach.
 */
export function syncMeaning(notes: readonly Note[]): void {
  const next = new Map<string, NotePassages>();
  const at = new Map<string, number>();
  for (const n of notes) {
    const p = passagesOf(n);
    if (p) { next.set(n.id, p); at.set(n.id, n.updatedAt); }
  }
  wanted = next;
  changedAt = at;
  if (live) reconcile();
}

function reconcile(): void {
  const next = wanted;
  const removes = [...known.keys()].filter((id) => !next.has(id));
  if (removes.length) {
    for (const id of removes) known.delete(id);
    queries.clear();
    void rpc().call("remove", removes).catch(() => undefined);
  }
  queue = [...next.values()].filter((p) => known.get(p.id) !== p.fp && inFlight.get(p.id) !== p.fp)
    .sort((a, b) => (changedAt.get(b.id) ?? 0) - (changedAt.get(a.id) ?? 0));
  reportProgress();
  void pump();
}

function reportProgress(extra: Partial<MeaningStatus> = {}): void {
  const pending = queue.length + inFlight.size;
  setStatus({ total: wanted.size, done: Math.max(0, wanted.size - pending), phase: pending ? "indexing" : "ready", ...extra });
}

/**
 * Worker padł (np. brak pamięci na telefonie): stan „error” zostaje widoczny, ale silnik wraca do punktu wyjścia,
 * więc następne `startMeaning` (zdarzenie modelu, „Spróbuj ponownie”, ponowne włączenie) zaczyna od nowa.
 */
function fail(e: unknown): void {
  epoch++;
  started = false;
  live = false;
  client?.dispose();
  client = null;
  queue = [];
  inFlight.clear();
  setStatus({ phase: "error", error: e instanceof Error ? e.message : String(e) });
}

async function pump(): Promise<void> {
  if (pumpingEpoch === epoch || !live) return;
  const my = epoch;
  pumpingEpoch = my;
  try {
    while (queue.length) {
      await new Promise<void>((r) => idle(r));
      // Po `stopMeaning` w czasie czekania ta pętla nie rusza kolejki nowego uruchomienia.
      if (my !== epoch || !live) return;
      const batch = queue.splice(0, BATCH_NOTES).filter((p) => wanted.get(p.id)?.fp === p.fp);
      if (!batch.length) continue;
      for (const p of batch) inFlight.set(p.id, p.fp);
      const ms = await rpc().call("index", batch);
      if (my !== epoch) return;
      // Notatka mogła w międzyczasie zniknąć albo stać się prywatna — wtedy od razu z indeksu.
      const gone: string[] = [];
      for (const p of batch) {
        inFlight.delete(p.id);
        if (wanted.has(p.id)) known.set(p.id, p.fp); else gone.push(p.id);
      }
      if (gone.length) void rpc().call("remove", gone).catch(() => undefined);
      const count = batch.reduce((s, p) => s + p.passages.length, 0);
      if (samples.length < 5) samples.push(ms / count);
      // Pamięć zapytań czyścimy po zakończeniu indeksu, nie po każdej porcji (pisane zapytanie nie liczy się od nowa).
      if (!queue.length) queries.clear();
      reportProgress({ msPerPassage: Math.round(samples.reduce((a, b) => a + b, 0) / samples.length) });
    }
  } catch (e) {
    if (my === epoch) fail(e);
  } finally {
    if (pumpingEpoch === my) pumpingEpoch = -1;
  }
}

/**
 * Ranking znaczeniowy dla wyszukiwarki: z pamięci, gdy jest; inaczej `null` i zapytanie w tle (`subscribe`
 * da znać o wyniku). Zwraca tylko pewne trafienia (`confidentHits`).
 */
export function lookupMeaning(text: string): string[] | null {
  const q = text.trim().toLowerCase();
  if (!live || q.length < 3) return null;
  const hit = queries.get(q);
  if (hit) return hit;
  if (!pendingQueries.has(q)) {
    pendingQueries.add(q);
    const my = epoch;
    rpc().call("query", q, QUERY_K, "query").then(
      (res) => {
        pendingQueries.delete(q);
        if (my !== epoch) return;
        if (queries.size >= QUERY_CACHE) queries.delete(queries.keys().next().value!);
        queries.set(q, confidentHits(res.filter((r) => wanted.has(r.id))).map((h) => h.id));
        emitQuery();
      },
      () => { pendingQueries.delete(q); },
    );
  }
  return null;
}

/** Notatki podobne do danej (z punktacją), bez niej samej i bez notatek spoza bieżącego zestawu. */
export async function similarNotes(id: string, k = 6): Promise<Scored[]> {
  if (!live) return [];
  const res = await rpc().call("similar", id, k + 4);
  return res.filter((r) => wanted.has(r.id)).slice(0, k);
}

/** Fragmenty notatki z pamięci podręcznej (ten sam obiekt notatki = bez ponownego liczenia). */
export { passagesOf };

/** Najbliższe notatki dla tekstu porównywanego jak fragment notatki (Skrzynka: podpowiedź etykiety i folderu). */
export async function nearestForText(text: string, k = 8): Promise<Scored[]> {
  if (!live || !text.trim()) return [];
  const res = await rpc().call("query", text.trim(), k + 4, "passage");
  return res.filter((r) => wanted.has(r.id)).slice(0, k);
}


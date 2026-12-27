/**
 * Kolejka zdjęć z budowy (plan Pracy R4.2). Pomiar w emulacji telefonu (`e2e/photo-save-perf.spec.ts`): zmniejszenie
 * zdjęcia 12 Mpx i zapis trwały p75 3,5 s, a przycisk „Zdjęcie” był przez ten czas zablokowany. Teraz wybrany plik
 * trafia od razu (bez zmniejszania) do osobnej bazy `kaczy-photo-queue`, a zmniejszenie, zapis w magazynie obrazów
 * i wpis w dzienniku idą w tle, jedno zdjęcie po drugim. Licznik (drugi argument `setPhotoQueueReporter`) pokazuje, ile czeka.
 *
 * Kształt danych dziennika się nie zmienia: wpis powstaje dopiero z gotowym kluczem obrazu, jak wcześniej.
 * Zamknięcie aplikacji w trakcie nie gubi zdjęcia — `resumePhotoQueue` dokańcza zaległe przy wejściu do Pracy;
 * wpis, który zdążył powstać przed przerwą, nie dubluje się (`once` w `attachPhotoEntry`).
 */
import { createStore, del as idbDel, entries as idbEntries, get as idbGet, set as idbSet, type UseStore } from "idb-keyval";
import { logDiag } from "@/lib/diagnostics";
import { IDB } from "@/lib/storage/names";
import { withTimeout } from "@/lib/withTimeout";
import { setSite } from "@/lib/study/store";
import { attachPhotoEntry, photoSiteId, placePhoto, storePhoto, type PhotoEntryResult, type PhotoTarget } from "./photoEntry";
import { imageStore } from "@/lib/imageStore";

export interface QueuedPhoto {
  file: Blob;
  site: string;
  /** Id budowy z chwili zrobienia zdjęcia: po zmianie jej nazwy zdjęcie nadal trafia do niej, nie do nowej (audyt B13). */
  siteId?: string;
  stage?: string;
  caption?: string;
  /** Komunikat po udanym zapisie; bez niego „Dodano zdjęcie do budowy „…””. */
  ok?: string;
  /** PR1: zdjęcie zgłasza usterkę — powstaje wpis-problem, nie zwykłe zdjęcie. */
  fault?: boolean;
  /** Miejsce inne niż osobny wpis (1.4). Starsza wersja aplikacji nie zna pola i doda zdjęcie jako wpis budowy. */
  target?: PhotoTarget;
  /** Moment wybrania zdjęcia; kolejność przetwarzania po ponownym uruchomieniu. */
  at: number;
  /** Telefon nie zdołał zmniejszyć zdjęcia (za mało pamięci, nieznany format): plik zostaje, ponawia tylko „Ponów”. */
  unreadable?: true;
}

/** Wynik jednego zdjęcia z kolejki; `error` = wyjątek zapisu (brak miejsca, baza zamknięta). */
export type QueueOutcome = PhotoEntryResult | "error";
/**
 * `err` tylko przy `error` — przyczyna do komunikatu (brak miejsca czy inny błąd). `kept`: niezapisane zdjęcie nadal
 * leży w bazie kolejki; `false` = jest tylko w pamięci tej karty i przepadnie po jej zamknięciu (B5).
 */
type Report = (outcome: QueueOutcome, item: QueuedPhoto, err: unknown, kept: boolean) => void;
type CountListener = (pending: number) => void;

/** Milcząca baza nie może zatrzymać zdjęcia: po tylu ms idzie dalej bez ochrony. */
const QUEUE_WRITE_TIMEOUT_MS = 4_000;
const LOCK = "notki-photo-queue";
/** Ponowienie nie bierze świeżych zdjęć: mogą być w toku w innej, otwartej karcie (ta pokaże ich wynik). */
const RESUME_MIN_AGE_MS = 60_000;
/** Jedno ponowienie dla zdjęć pominiętych jako świeże (aplikacja zamknięta tuż po zrobieniu zdjęcia i otwarta od razu). */
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let db: UseStore | null = null;
const store = () => (db ??= createStore(IDB.photoQueue, "photos"));

let count = 0;
let onCount: CountListener = () => {};
const countListeners = new Set<() => void>();
const bump = (d: number) => {
  count = Math.max(0, count + d);
  onCount(count);
  countListeners.forEach((l) => l());
};

/** W3.1: liczba zdjęć w kolejce tej karty — dla linii stanu danych (`useSyncExternalStore`). */
export const getPhotoQueueCount = () => count;
export function subscribePhotoQueueCount(l: () => void): () => void {
  countListeners.add(l);
  return () => { countListeners.delete(l); };
}
/** Klucze już przyjęte w tej karcie: ponowienie przy wejściu do Pracy nie bierze ich drugi raz. */
const taken = new Set<string>();
let chain: Promise<void> = Promise.resolve();
/** Miniatury nowych zdjęć — po jednej, poza kolejką zapisu. */
let thumbs: Promise<void> = Promise.resolve();
let report: Report = () => {};
/** Klucz zdjęcia, którego zapis właśnie trwa (do „Anuluj” na ekranie kolejki). */
let working: string | null = null;

/**
 * Kto pokazuje wyniki (komunikat „Dodano zdjęcie…”) i licznik („Zapisuję 2 zdjęcia…”). Ustawiany raz przez widok
 * Pracy; zostaje po wyjściu z niej, więc zdjęcie dokończone na innym ekranie też ma komunikat, a licznik znika.
 * Wszystkie przyciski zdjęcia są w Pracy, więc nic nie trafia do kolejki przed ustawieniem.
 */
export function setPhotoQueueReporter(fn: Report, count?: CountListener): void {
  report = fn;
  if (count) onCount = count;
}

/** Jedno zdjęcie naraz, także między kartami (`navigator.locks`); bez blokady — kolejka obietnic w module. */
function run(key: string, item: QueuedPhoto, persisted: boolean, resumed: boolean): void {
  taken.add(key);
  bump(1);
  let settled = false;
  /** Zdejmuje zdjęcie z licznika — dokładnie raz, także po wyjątku. */
  const settle = () => {
    if (settled) return;
    settled = true;
    working = null;
    bump(-1);
  };
  const job = async () => {
    let ref: string | null = null;
    let failure: unknown;
    let kept = false;
    const work = async (): Promise<QueueOutcome | null> => {
      working = key;
      // Druga karta mogła już to zdjęcie dokończyć (obie ponawiają kolejkę przy wejściu do Pracy).
      if (persisted && (await idbGet(key, store()).catch(() => item)) === undefined) return null;
      let outcome: QueueOutcome;
      try {
        ref = await storePhoto(item.file);
        outcome = !ref ? "too-big" : item.target ? placePhoto(ref, { ...item, target: item.target }) : attachPhotoEntry(ref, item.site, { siteId: item.siteId, stage: item.stage, caption: item.caption, fault: item.fault, at: item.at, once: resumed });
      } catch (err) {
        logDiag("error", "photoQueue", "cannot save photo", err);
        failure = err;
        outcome = "error";
      }
      // Błąd zapisu zostawia plik w kolejce — następne wejście do Pracy spróbuje znowu (też w tej karcie: klucz
      // wraca do puli ponowienia). Zdjęcie, którego telefon nie zmniejszył, też zostaje (B4 audytu 2026-12-23): to może być
      // jedyny egzemplarz, a przyczyną bywa chwilowy brak pamięci. Znacznik wyłącza je z samoczynnych ponowień.
      if (outcome === "error" || outcome === "too-big") {
        taken.delete(key);
        kept = persisted;
        if (persisted && outcome === "too-big") await idbSet(key, { ...item, unreadable: true }, store()).catch(() => {});
      } else if (persisted) await idbDel(key, store()).catch(() => {});
      return outcome;
    };
    const outcome = typeof navigator !== "undefined" && navigator.locks ? await navigator.locks.request(LOCK, work) : await work();
    settle();
    if (outcome) report(outcome, item, failure, kept);
    // Miniatura w tle, po komunikacie i osobnym łańcuchem — nie opóźnia zapisu następnego zdjęcia z serii, a pierwsze
    // wejście do Dziennika nie robi ich wszystkich naraz.
    if (ref) { const r = ref; thumbs = thumbs.then(() => imageStore.warmThumb(r)); }
  };
  // Wyjątek poza zapisem (blokada kart, komunikat) nie może zerwać łańcucha: następne zdjęcia nigdy by nie ruszyły.
  chain = chain.then(job).catch((err) => {
    logDiag("error", "photoQueue", "queue step failed", err);
    if (settled) return;
    taken.delete(key);
    settle();
    report("error", item, err, persisted);
  }).catch((err) => logDiag("error", "photoQueue", "queue report failed", err));
}

/** Zapis wiersza kolejki; `false` = bez ochrony. Zapis spóźniony ponad limit jest kasowany: nikt by go już nie zdjął, a zdjęcie wróciłoby drugi raz. */
async function persistRow(key: string, row: QueuedPhoto): Promise<boolean> {
  const write = idbSet(key, row, store());
  try {
    await withTimeout(write, QUEUE_WRITE_TIMEOUT_MS, "Kolejka zdjęć nie odpowiada");
    return true;
  } catch (err) {
    logDiag("warn", "photoQueue", "queue db unavailable", err);
    void write.then(() => idbDel(key, store())).catch(() => {});
    return false;
  }
}

/**
 * Przyjmuje zdjęcie do kolejki i wraca od razu po zapisie pliku (bez zmniejszania). Gdy baza kolejki nie działa
 * (tryb prywatny, brak miejsca), zdjęcie i tak przechodzi przez kolejkę, tylko bez ochrony przed zamknięciem.
 */
export async function enqueuePhoto(file: Blob, site: string, extra: { siteId?: string; stage?: string; caption?: string; ok?: string; fault?: boolean; at?: number; target?: PhotoTarget } = {}): Promise<void> {
  const item: QueuedPhoto = { file, site, siteId: extra.siteId ?? photoSiteId(site), at: extra.at ?? Date.now() };
  if (extra.stage) item.stage = extra.stage;
  if (extra.caption) item.caption = extra.caption;
  if (extra.ok) item.ok = extra.ok;
  if (extra.fault) item.fault = true;
  if (extra.target) item.target = extra.target;
  const key = `${item.at}-${crypto.randomUUID()}`;
  const persisted = await persistRow(key, item);
  // Bieżąca budowa od razu, przy stuknięciu — jak dawniej po zapisie; zapis w tle już jej nie przestawia.
  setSite(site);
  run(key, item, persisted, false);
}

/**
 * Ochrona zdjęcia, które zapisuje sam ekran (punkt, usterka, arkusz wpisu): surowy plik leży w bazie kolejki, dopóki ekran
 * nie powie, jak poszło. Aplikacja zamknięta w trakcie dokończy je przy następnym wejściu do Pracy (`placePhoto`).
 * Zwrócona funkcja mówi, czy plik został w kolejce: po `saved` znika, po błędzie czeka.
 */
export async function guardPhoto(file: Blob, item: { site: string; target: PhotoTarget; caption?: string; ok?: string }): Promise<(result: "saved" | "failed" | "too-big") => Promise<boolean>> {
  const row: QueuedPhoto = { file, ...item, siteId: photoSiteId(item.site), at: Date.now() };
  const key = `${row.at}-${crypto.randomUUID()}`;
  taken.add(key);
  if (!(await persistRow(key, row))) return () => Promise.resolve(false);
  return async (result) => {
    if (result === "saved") { await idbDel(key, store()).catch(() => {}); return false; }
    if (result === "too-big") await idbSet(key, { ...row, unreadable: true }, store()).catch(() => {});
    taken.delete(key);
    countListeners.forEach((l) => l());
    return true;
  };
}

function isQueued(v: unknown): v is QueuedPhoto {
  const o = v as Partial<QueuedPhoto> | null;
  // Bez `instanceof Blob`: w testach (jsdom) baza oddaje Blob z innego świata. Wystarczy, że ma rozmiar.
  return !!o && typeof o.file === "object" && o.file !== null && typeof o.file.size === "number" && typeof o.site === "string" && (o.site.length > 0 || !!o.target) && typeof o.at === "number";
}

/**
 * Dokańcza zdjęcia zostawione przez zamkniętą aplikację. Bezpieczne do wielokrotnego wołania. `now` — „Ponów” w dymku
 * błędu (P0.3): bierze też świeże zdjęcia; te w toku w tej karcie i tak pomija `taken`. Pominięte świeże wracają same,
 * gdy skończą minutę (`retryTimer`).
 */
export async function resumePhotoQueue({ now = false }: { now?: boolean } = {}): Promise<number> {
  let rows: [IDBValidKey, unknown][];
  try {
    rows = await idbEntries(store());
  } catch {
    return 0;
  }
  // Wiek ujemny (przestawiony zegar) nie znaczy „świeże”.
  const freshFor = (v: unknown) => {
    const age = Date.now() - ((v as QueuedPhoto)?.at ?? 0);
    return age >= 0 && age < RESUME_MIN_AGE_MS ? RESUME_MIN_AGE_MS - age : 0;
  };
  const waiting = rows.filter(([k, v]) => typeof k === "string" && !taken.has(k) && (now || !(v as QueuedPhoto)?.unreadable));
  const fresh = now ? [] : waiting.filter(([, v]) => freshFor(v) > 0);
  if (fresh.length > 0) {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(() => { retryTimer = null; void resumePhotoQueue(); }, Math.max(...fresh.map(([, v]) => freshFor(v))));
  }
  const todo = waiting
    .filter((r) => !fresh.includes(r))
    .sort(([, a], [, b]) => ((a as QueuedPhoto)?.at ?? 0) - ((b as QueuedPhoto)?.at ?? 0));
  let n = 0;
  for (const [k, v] of todo) {
    const key = k as string;
    if (!isQueued(v)) { await idbDel(key, store()).catch(() => {}); continue; }
    run(key, v, true, true);
    n += 1;
  }
  return n;
}

/**
 * Zdjęcie w kolejce do ekranu kolejki (B2.6 planu końcowego): `saving` — zapis trwa, `queued` — czeka w kolejce tej
 * karty, `stalled` — zapis się nie udał albo aplikację zamknięto (wraca przy „Ponów” i przy wejściu do Pracy), `unreadable` — telefon nie
 * zmniejszył zdjęcia (wraca tylko przy „Ponów”; plik można pobrać).
 */
export interface QueuedPhotoRow {
  key: string;
  site: string;
  at: number;
  size: number;
  file: Blob;
  state: "saving" | "queued" | "stalled" | "unreadable";
}

/** Zdjęcia w bazie kolejki (także te, których zapis się nie udał i czekają na ponowienie), od najstarszego. */
export async function listQueuedPhotos(): Promise<QueuedPhotoRow[]> {
  let rows: [IDBValidKey, unknown][];
  try { rows = await idbEntries(store()); } catch { return []; }
  return rows
    .filter((r): r is [string, QueuedPhoto] => typeof r[0] === "string" && isQueued(r[1]))
    .map(([key, v]) => ({ key, site: v.site, at: v.at, size: v.file.size, file: v.file, state: key === working ? "saving" as const : taken.has(key) ? "queued" as const : v.unreadable ? "unreadable" as const : "stalled" as const }))
    .sort((a, b) => a.at - b.at);
}

/**
 * „Anuluj” zdjęcie z kolejki (B2.6): usuwa plik z bazy kolejki. Zdjęcie właśnie zapisywane nie da się już cofnąć
 * (`false`); czekające w łańcuchu tej karty zostanie pominięte (`run` sprawdza, czy plik jeszcze jest w bazie).
 */
export async function cancelQueuedPhoto(key: string): Promise<boolean> {
  if (working === key) return false;
  try { await idbDel(key, store()); } catch { return false; }
  countListeners.forEach((l) => l());
  return true;
}

/** Czeka, aż kolejka tej karty się opróżni (testy, „Zakończ dzień”). */
export function photoQueueIdle(): Promise<void> {
  return chain;
}

export function resetPhotoQueueForTests(): void {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  count = 0;
  taken.clear();
  chain = Promise.resolve();
  report = () => {};
  onCount = () => {};
  db = null;
}

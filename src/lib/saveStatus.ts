import { useSyncExternalStore } from "react";
import { logDiag } from "@/lib/diagnostics";

/**
 * Status zapisu na dysk (IndexedDB) i niezatwierdzonych szkiców.
 *
 * - `saving`  — są aktualizacje dokumentu, których transakcja IndexedDB jeszcze się nie zakończyła,
 * - `saved`   — ostatnia seria zapisów zakończona (pokazywane chwilę),
 * - `error`   — IndexedDB odrzuciło zapis; zmiany są tylko w pamięci karty.
 *
 * `dirtyDrafts` to liczba otwartych edytorów ze zmianami, których nie zatwierdzono do dokumentu.
 */
type SavePhase = "idle" | "saving" | "saved" | "error";

interface SaveStatus {
  phase: SavePhase;
  pendingWrites: number;
  dirtyDrafts: number;
  /** Kiedy skończyła się ostatnia seria zapisów (ms) — pieczątka „ZAPISANO 14:02” (DW-2). `null` = jeszcze nic w tej sesji. */
  savedAt: number | null;
}

/** Strukturalne typy — yjs / y-indexeddb wolno importować tylko w `yjsStore.ts`. */
interface DocLike {
  on(event: "update", fn: (update: Uint8Array, origin: unknown) => void): void;
}
interface PersistenceLike {
  db: { transaction(stores: string[], mode: "readwrite"): IDBTransaction; addEventListener?(type: "abort", fn: () => void): void } | null;
  whenSynced: Promise<unknown>;
}

const SAVED_VISIBLE_MS = 1600;

let state: SaveStatus = { phase: "idle", pendingWrites: 0, dirtyDrafts: 0, savedAt: null };
const listeners = new Set<() => void>();
const dirtyDraftIds = new Set<string>();
let savedTimer: ReturnType<typeof setTimeout> | null = null;

function emit(next: SaveStatus) {
  state = next;
  // Stan dla testów e2e (`waitForSaved`): czytany wprost, bez wywoływania `beforeunload` i jego skutków.
  if (typeof document !== "undefined") document.documentElement.dataset.saveState = unsavedReason(next) ?? "clean";
  listeners.forEach((l) => l());
}

export function getSaveStatus(): SaveStatus {
  return state;
}

function subscribeSaveStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useSaveStatus(): SaveStatus {
  return useSyncExternalStore(subscribeSaveStatus, getSaveStatus, getSaveStatus);
}

function unsavedReason(s: SaveStatus): "error" | "pending" | "draft" | null {
  if (s.phase === "error") return "error";
  if (s.pendingWrites > 0) return "pending";
  if (s.dirtyDrafts > 0) return "draft";
  return null;
}

/** Czy zamknięcie karty teraz mogłoby zgubić zmiany. */
export function hasUnsavedWork(): boolean {
  return unsavedReason(state) !== null;
}

/** Edytor zgłasza (lub cofa zgłoszenie), że ma zmiany niezatwierdzone do dokumentu. */
export function setDraftDirty(id: string, dirty: boolean) {
  if (dirty === dirtyDraftIds.has(id)) return;
  if (dirty) dirtyDraftIds.add(id);
  else dirtyDraftIds.delete(id);
  emit({ ...state, dirtyDrafts: dirtyDraftIds.size });
}

function writeStarted() {
  if (savedTimer) { clearTimeout(savedTimer); savedTimer = null; }
  emit({ ...state, phase: state.phase === "error" ? "error" : "saving", pendingWrites: state.pendingWrites + 1 });
}

function writeFinished(ok: boolean, recovered = false) {
  const pendingWrites = Math.max(0, state.pendingWrites - 1);
  if (!ok) {
    emit({ ...state, phase: "error", pendingWrites });
    return;
  }
  // Błąd jest „lepki”: nieudana aktualizacja przyrostowa nie trafi na dysk przy kolejnych zapisach. Stan wraca do
  // normy dopiero po zapisaniu całego dokumentu (`recovered`) albo po przeładowaniu karty.
  if (state.phase === "error" && !recovered) {
    emit({ ...state, pendingWrites });
    return;
  }
  if (pendingWrites > 0) {
    emit({ ...state, phase: "saving", pendingWrites });
    return;
  }
  emit({ ...state, phase: "saved", pendingWrites: 0, savedAt: Date.now() });
  savedTimer = setTimeout(() => {
    savedTimer = null;
    if (state.phase === "saved") emit({ ...state, phase: "idle" });
  }, SAVED_VISIBLE_MS);
}

/**
 * Pusta transakcja zapisu na tym samym magazynie kończy się dopiero po wcześniejszych
 * (IndexedDB szereguje transakcje na magazynie), więc jej `oncomplete` znaczy „aktualizacje są na dysku”.
 */
function whenFlushed(persistence: PersistenceLike, content?: Uint8Array): Promise<void> {
  return new Promise((resolve, reject) => {
    const db = persistence.db;
    if (!db) {
      persistence.whenSynced.then(() => resolve(), reject);
      return;
    }
    try {
      const tx = db.transaction(["updates"], "readwrite");
      if (content) tx.objectStore("updates").add(content);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB: błąd zapisu"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB: zapis przerwany"));
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Baza nie otworzyła się przy starcie: aplikacja działa na samej pamięci, więc baner jest od razu, nie po pierwszej
 * zmianie. Gdy baza jednak wstanie (`opened`), y-indexeddb sam dopisuje cały stan dokumentu i błąd znika.
 */
export function reportStorageDown(opened: Promise<unknown>) {
  writeStarted();
  writeFinished(false);
  void opened.then(() => { writeStarted(); writeFinished(true, true); }, () => undefined);
}

/** Zablokowane lub niedostępne IndexedDB nie odpowiada — bez limitu „Zapisywanie…” wisiałoby bez końca. */
export const FLUSH_TIMEOUT_MS = 15_000;

/**
 * Podpina dokument pod status zapisu. `getPersistence` jest funkcją, bo store podmienia
 * obiekt persistence w testach (`resetForTests`).
 *
 * y-indexeddb zapisuje w osobnej transakcji, której błędu nie zgłasza. Przy braku miejsca ona się wycofuje, a pusta
 * transakcja przechodzi i widać było „Zapisano”. Dlatego słuchamy `abort` na bazie (zdarzenie bąbelkuje z transakcji),
 * a po stracie dopisujemy cały stan (`fullState`): bez brakującego kawałka Yjs nie pokaże też późniejszych zmian.
 */
export function trackPersistence(doc: DocLike, getPersistence: () => PersistenceLike, fullState?: () => Uint8Array) {
  const watched = new WeakSet<object>();
  let lost = false;
  /** Po wycofanym zapisie „zapisane” jest dopiero wtedy, gdy uda się dopisać cały stan. */
  const flush = async (persistence: PersistenceLike): Promise<boolean> => {
    await whenFlushed(persistence);
    if (!lost) return false;
    logDiag("error", "yjs", "zapis do IndexedDB wycofany — ponawiam z całym stanem");
    if (!fullState) throw new Error("IndexedDB: zapis wycofany");
    await whenFlushed(persistence, fullState());
    lost = false;
    return true;
  };
  const track = (persistence: PersistenceLike) => {
    writeStarted();
    // Własny licznik zamiast opakowania obietnicy: nie dokłada cykli mikrozadań do ścieżki zapisu.
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      logDiag("error", "yjs", "zapis do IndexedDB bez odpowiedzi — przerwano oczekiwanie");
      writeFinished(false);
    }, FLUSH_TIMEOUT_MS);
    // Pusta transakcja dopiero w mikrozadaniu: gdy baza otwiera się później (Z-16.1B, `resetForTests`), ten
    // słuchacz stoi przed słuchaczem y-indexeddb, a utworzona wcześniej pusta transakcja skończyłaby się przed
    // prawdziwym zapisem — „Zapisano” za wcześnie. Po wszystkich słuchaczach `update` kolejność jest właściwa.
    Promise.resolve().then(() => flush(persistence)).then(
      (recovered) => { if (settled) return; settled = true; clearTimeout(timer); writeFinished(true, recovered); },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        logDiag("error", "yjs", "zapis do IndexedDB nie powiódł się", err);
        writeFinished(false);
      },
    );
  };
  doc.on("update", (_update: Uint8Array, origin: unknown) => {
    const persistence = getPersistence();
    // Baza jeszcze nie otwarta (wymiana dokumentu przy starcie, Z-16.1B) — nie ma zapisu do śledzenia.
    if (!persistence) return;
    // Wczytanie z IndexedDB nie jest zapisem.
    if (origin === persistence) return;
    if (persistence.db && !watched.has(persistence.db)) {
      watched.add(persistence.db);
      persistence.db.addEventListener?.("abort", () => {
        // Nieudane nadrabianie też daje `abort`: bez tego warunku kręciłoby się w kółko.
        if (lost) return;
        lost = true;
        // Zdarzenie bywa późniejsze niż „Zapisano” z pustej transakcji, więc nadrabianie rusza stąd, bez czekania na zmianę.
        track(persistence);
      });
    }
    track(persistence);
  });
}

import { useEffect, useSyncExternalStore } from "react";
import { isPackagedApp } from "@/lib/native/platform";
import { subscribeSwInfo, swRegistering } from "@/lib/registerSW";

/**
 * „Gotowe do pracy bez zasięgu” (2.7): czy pliki aplikacji naprawdę leżą w telefonie. Liczy je service worker
 * (`public/sw-offline.js`), bo tylko on zna listę swojej wersji. Moduł leniwy: nie importować go z `main.tsx` ani
 * `registerSW.ts` (budżet paczki startowej).
 */

/** Odpowiedź workera: pliki aplikacji oraz PDF-y Pracy i Plany (`work*`). */
export interface OfflineCounts {
  total: number;
  have: number;
  workTotal: number;
  workHave: number;
  error?: "quota" | "network";
}

export type OfflineState =
  | { kind: "checking" }
  /** Pierwsza instalacja; bez liczb, gdy instalujący się worker nie odpowiada. */
  | { kind: "downloading"; have?: number; total?: number }
  | { kind: "ready" }
  /** Aplikacja jest, brakuje PDF-ów Pracy albo Planów. */
  | { kind: "no-work" }
  | { kind: "incomplete" }
  | { kind: "no-space" }
  /** Worker sprzed tej funkcji: aplikacja się otworzy, ale nie wiadomo, czy ma wszystkie pliki. */
  | { kind: "unknown" }
  | { kind: "unsupported" };

export interface OfflineInput {
  native: boolean;
  /** Worker, który pytamy: działający, instalujący się albo żaden (instalacja przerwana). `null` = brak obsługi. */
  worker: "active" | "installing" | "none" | null;
  counts: OfflineCounts | null;
}

export function offlineState({ native, worker, counts }: OfflineInput): OfflineState {
  // APK ma wszystkie pliki w środku, a workera nie używa.
  if (native) return { kind: "ready" };
  if (worker === null) return { kind: "unsupported" };
  if (counts?.error === "quota") return { kind: "no-space" };
  if (worker === "none") return { kind: "incomplete" };
  if (worker === "installing") return counts && counts.total > 0 ? { kind: "downloading", have: counts.have, total: counts.total } : { kind: "downloading" };
  if (!counts || counts.total === 0) return { kind: "unknown" };
  if (counts.have < counts.total) return { kind: "incomplete" };
  return counts.workHave < counts.workTotal ? { kind: "no-work" } : { kind: "ready" };
}

/** Człon linii „Na telefonie: …” na Budowie; `null` = nic do powiedzenia. */
export function offlineShort(s: OfflineState): string | null {
  switch (s.kind) {
    case "downloading": return s.total ? `bez zasięgu: pobieram ${s.have} z ${s.total}` : "bez zasięgu: pobieram pliki";
    case "ready": return "bez zasięgu: gotowe";
    case "no-work": return "bez zasięgu: bez PDF i Planów";
    case "incomplete": return "bez zasięgu: brakuje plików";
    case "no-space": return "bez zasięgu: brak miejsca";
    default: return null;
  }
}

export function offlineLong(s: OfflineState): string {
  switch (s.kind) {
    case "checking": return "Sprawdzam pliki…";
    case "downloading": return s.total ? `Pobieram pliki: ${s.have} z ${s.total}. Nie zamykaj aplikacji.` : "Pobieram pliki. Nie zamykaj aplikacji.";
    case "ready": return "Gotowe do pracy bez zasięgu: notatki, Praca, PDF-y i Plany. Synchronizacja wymaga internetu, a Nauka, statystyki, plany z PDF i rozpoznawanie tekstu działają bez niego dopiero po pierwszym użyciu z siecią.";
    case "no-work": return "Notatki i Praca działają bez zasięgu. PDF-y i Plany trzeba jeszcze pobrać (ok. 1 MB).";
    case "incomplete": return "Brakuje części plików. Połącz się z internetem i pobierz je.";
    case "no-space": return "Za mało miejsca w telefonie. Zwolnij miejsce i spróbuj ponownie.";
    case "unknown": return "Aplikacja otworzy się bez zasięgu.";
    case "unsupported": return "Ta przeglądarka nie zapisze aplikacji do pracy bez zasięgu. Otwórz NOTKI w Chrome albo Safari.";
  }
}

/** Podpis przycisku, który dociąga pliki; `null` = nie ma czego pobierać. */
export function offlineAction(s: OfflineState): string | null {
  if (s.kind === "no-work") return "Pobierz na budowę";
  if (s.kind === "incomplete") return "Pobierz brakujące";
  return s.kind === "no-space" ? "Spróbuj ponownie" : null;
}

/** Pytanie do workera przez osobny kanał. Starszy worker nie odpowiada, stąd limit czasu. */
function ask(worker: ServiceWorker, type: "OFFLINE_STATUS" | "OFFLINE_FILL", timeoutMs: number): Promise<OfflineCounts | null> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const done = (v: OfflineCounts | null) => { window.clearTimeout(timer); port1.close(); resolve(v); };
    const timer = window.setTimeout(() => done(null), timeoutMs);
    port1.onmessage = (e: MessageEvent<OfflineCounts | null>) => done(e.data);
    try { worker.postMessage({ type }, [port2]); } catch { done(null); }
  });
}

let state: OfflineState = { kind: "checking" };
let filling = false;
let snapshot: { state: OfflineState; filling: boolean } = { state, filling };
const listeners = new Set<() => void>();
function set(next: OfflineState, busy = filling) {
  if (busy === filling && JSON.stringify(next) === JSON.stringify(state)) return;
  state = next;
  filling = busy;
  snapshot = { state, filling };
  listeners.forEach((l) => l());
}

/** Działający worker ma pierwszeństwo: nowa wersja w trakcie instalacji nie zmienia tego, że obecna jest kompletna. */
const workerOf = (reg: ServiceWorkerRegistration | null | undefined) => reg?.active ?? reg?.waiting ?? reg?.installing ?? null;

let poll: number | undefined;
/** Ile razy z rzędu działający worker nie odpowiedział w 4 s. */
let silent = 0;
async function refresh(): Promise<void> {
  window.clearTimeout(poll);
  if (isPackagedApp()) { set({ kind: "ready" }); return; }
  const registering = swRegistering();
  if (!registering) { set({ kind: "unsupported" }); return; }
  await registering;
  let registration: ServiceWorkerRegistration | undefined;
  // Przeglądarka z zablokowanymi danymi strony odrzuca samo pytanie.
  try { registration = await navigator.serviceWorker.getRegistration(); } catch { set({ kind: "unsupported" }); return; }
  const worker = workerOf(registration);
  const role = !worker ? "none" : worker === registration?.installing ? "installing" : "active";
  const counts = worker ? await ask(worker, "OFFLINE_STATUS", 4000) : null;
  const again = () => { if (listeners.size > 0) poll = window.setTimeout(() => void refresh(), 1000); };
  // Wolny telefon dopiero budzi workera: pytamy jeszcze dwa razy, zanim uznamy go za starszy niż ta funkcja.
  if (role === "active" && !counts && ++silent < 3) { again(); return; }
  if (counts) silent = 0;
  // „Za mało miejsca” zostaje do następnej próby: samo liczenie plików tego nie wie.
  if (state.kind === "no-space" && counts && counts.workHave < counts.workTotal) return;
  set(offlineState({ native: false, worker: role, counts }));
  if (role === "installing") again();
}

/**
 * Dociąga brakujące pliki; `true` = jest komplet. Po przerwanej instalacji przeglądarka wyrzuca workera, więc rejestrujemy
 * go od nowa.
 */
export async function fillOffline(): Promise<boolean> {
  if (filling) return false;
  set(state, true);
  let worker: ServiceWorker | null | undefined;
  try {
    worker = (await navigator.serviceWorker.getRegistration())?.active;
    if (!worker) worker = (await navigator.serviceWorker.register("/sw.js", { scope: "/" })).active;
    if (!worker) return false;
    // Na słabej sieci pobieranie trwa dłużej niż limit: następna prośba dołącza do tego samego pobierania.
    let counts: OfflineCounts | null = null;
    for (let i = 0; i < 5 && !counts; i++) counts = await ask(worker, "OFFLINE_FILL", 180_000);
    if (counts) set(offlineState({ native: false, worker: "active", counts }), false);
  } catch {
    // Bez sieci rejestracja się nie uda: stan zostaje, przycisk działa dalej.
  } finally {
    set(state, false);
    if (!worker) void refresh();
  }
  return state.kind === "ready";
}

/** Czy pobierać bez pytania: jest sieć i nie włączono oszczędzania danych. */
const mayFetchQuietly = () => navigator.onLine !== false
  && (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData !== true;

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); if (listeners.size === 0) window.clearTimeout(poll); };
}
const getSnapshot = () => snapshot;

/**
 * Stan plików do pracy bez zasięgu. `auto` (Budowa): PDF-y i Plany dociągają się same (po zerwaniu znowu, gdy wróci zasięg, najwyżej trzy razy),
 * więc „Pobierz na budowę” zostaje na słabą sieć i tryb oszczędzania danych.
 */
let autoBusy = false;
/** Limit na otwarcie aplikacji: instalacja, która ciągle pada, pobierałaby całość od nowa bez końca. */
let autoLeft = 3;
export function useOfflineReady(auto = false): { state: OfflineState; filling: boolean } {
  const value = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  useEffect(() => {
    void refresh();
    return subscribeSwInfo(() => void refresh());
  }, []);
  const missing = value.state.kind === "no-work" || value.state.kind === "incomplete";
  useEffect(() => {
    if (!auto || !missing) return;
    const start = () => {
      if (autoBusy || autoLeft <= 0 || !mayFetchQuietly()) return;
      autoBusy = true;
      autoLeft--;
      // Zerwane pobieranie wolno powtórzyć, gdy zasięg wróci.
      void fillOffline().finally(() => { autoBusy = false; });
    };
    start();
    // Zasięg wraca przy otwartej Budowie: pobieranie rusza samo.
    window.addEventListener("online", start);
    return () => window.removeEventListener("online", start);
  }, [auto, missing]);
  return value;
}

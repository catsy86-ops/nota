import type { YjsStore } from "@/lib/yjsStore";
import type { VersionsStore } from "@/lib/versionsStore";
import { redactNotifyLog } from "@/lib/push/history";
import { redactActions } from "@/lib/actionHistory";
import { IDB } from "@/lib/storage/names";
import { jsonKey, readKey, SKARBIEC, writeKey } from "@/lib/storage/keys";

/**
 * Jawne ślady notatki, która została prywatna (audyt OWASP 2026-12-24): historia wersji, tytuły w historii powiadomień,
 * Ostatnie akcje i zapisany indeks szukania.
 * Blokada na innym urządzeniu przychodzi synchronizacją, więc sprzątanie patrzy na dokument, a nie na kliknięcie.
 * Zapamiętane identyfikatory mówią kopiom dziennym, że usunięta notatka była prywatna (`compareSnapshot`).
 */
const SEEN_MAX = 5000;
const seenKey = jsonKey<string[]>(SKARBIEC.seen, (v) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length <= 200).slice(-SEEN_MAX) : null), [], { sensitive: true });

export const readSeenPrivate = (): ReadonlySet<string> => new Set(readKey(seenKey));

/** Zapisany indeks szukania ma słowa notatki; bez zrzutu Worker zbuduje go od nowa, już bez niej. */
async function dropSearchSnapshot(): Promise<void> {
  const { createStore, del } = await import("idb-keyval");
  await del("snapshot", createStore(IDB.noteIndex, "index")).catch(() => undefined);
}

/** Jeden przebieg: dopisuje zablokowane, zapomina te, którym zdjęto blokadę, i sprząta ślady nowych. */
export async function sweepPrivateTraces(store: Pick<YjsStore, "lockedNoteIds" | "notesMap" | "restoreFutureFields">, versions: Pick<VersionsStore, "purge">, extra: Iterable<string> = []): Promise<void> {
  store.restoreFutureFields();
  const before = readSeenPrivate();
  const seen = new Set([...before, ...extra, ...store.lockedNoteIds()]);
  for (const id of seen) {
    const y = store.notesMap.get(id);
    if (y && y.get("locked") !== true) seen.delete(id);
  }
  const fresh = [...seen].filter((id) => !before.has(id));
  // Dla wszystkich, nie tylko nowych: wpis mógł powstać, zanim ta wersja zaczęła go czyścić.
  redactActions(seen);
  if (fresh.length) {
    await dropSearchSnapshot();
    await versions.purge(fresh);
    await redactNotifyLog(new Set(fresh));
  }
  // Zapis na końcu: przerwane sprzątanie powtórzy się przy następnym starcie.
  if (fresh.length || seen.size !== before.size) writeKey(seenKey, [...seen]);
}

let stop: (() => void) | null = null;

/** Sprzątanie po starcie i po każdej zablokowanej notatce, także przysłanej z innego urządzenia. */
export function startPrivateTraces(store: YjsStore, versions: VersionsStore): () => void {
  stop?.();
  const pending = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let chain: Promise<void> = Promise.resolve();
  const run = () => {
    timer = null;
    const ids = [...pending];
    pending.clear();
    chain = chain.then(() => sweepPrivateTraces(store, versions, ids)).catch(() => undefined);
  };
  const plan = () => { timer ??= setTimeout(run, 500); };
  const observer = (events: { target: unknown; path: (string | number)[]; changes: { keys: Map<string, unknown> } }[]) => {
    for (const e of events) {
      const ids = e.target === store.notesMap ? [...e.changes.keys.keys()] : e.path.length === 1 && e.changes.keys.has("locked") ? [String(e.path[0])] : [];
      for (const id of ids) if (store.notesMap.get(id)?.get("locked") === true) { pending.add(id); plan(); }
      // Zdjęcie blokady: identyfikator ma zniknąć z listy.
      if (e.path.length === 1 && e.changes.keys.has("locked")) plan();
    }
  };
  store.notesMap.observeDeep(observer as Parameters<typeof store.notesMap.observeDeep>[0]);
  run();
  stop = () => {
    store.notesMap.unobserveDeep(observer as Parameters<typeof store.notesMap.observeDeep>[0]);
    if (timer) clearTimeout(timer);
    stop = null;
  };
  return stop;
}

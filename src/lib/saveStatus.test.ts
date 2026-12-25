import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { FLUSH_TIMEOUT_MS, getSaveStatus, hasUnsavedWork, reportStorageDown, setDraftDirty, trackPersistence } from "@/lib/saveStatus";

/** Minimalny dokument: `change()` emituje zdarzenie `update` jak Y.Doc przy lokalnej zmianie. */
function fakeDoc() {
  let handler: ((u: Uint8Array, origin: unknown) => void) | null = null;
  return {
    on: (_e: "update", fn: (u: Uint8Array, origin: unknown) => void) => { handler = fn; },
    change: () => handler?.(new Uint8Array(), "local"),
  };
}

/** Minimalny dublet IndexeddbPersistence: transakcję kończymy ręcznie. */
function fakePersistence() {
  const txs: { oncomplete?: () => void; onerror?: () => void; onabort?: () => void; error?: Error }[] = [];
  const persistence = {
    db: { transaction: () => { const tx = {}; txs.push(tx); return tx as unknown as IDBTransaction; } },
    whenSynced: Promise.resolve(),
  };
  return { persistence, txs };
}

const tick = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

describe("saveStatus", () => {
  it("pusta transakcja powstaje po słuchaczach zarejestrowanych później (baza otwarta z opóźnieniem)", async () => {
    const order: string[] = [];
    const tx: { oncomplete?: () => void } = {};
    const handlers: ((u: Uint8Array, origin: unknown) => void)[] = [];
    const doc = { on: (_e: "update", fn: (u: Uint8Array, origin: unknown) => void) => { handlers.push(fn); } };
    const persistence = {
      db: { transaction: () => { order.push("pusta"); return tx as unknown as IDBTransaction; } },
      whenSynced: Promise.resolve(),
    };
    trackPersistence(doc, () => persistence);
    // Jak y-indexeddb podpięte po `trackPersistence`: zapis otwiera transakcję synchronicznie w słuchaczu.
    doc.on("update", () => { order.push("zapis"); });
    handlers.forEach((h) => h(new Uint8Array(), "local"));
    await tick();
    expect(order).toEqual(["zapis", "pusta"]);
    tx.oncomplete?.();
    await tick();
  });

  it("stan zapisu trafia na <html> jako data-save-state", async () => {
    setDraftDirty("d1", true);
    expect(document.documentElement.dataset.saveState).toBe("draft");
    setDraftDirty("d1", false);
    expect(document.documentElement.dataset.saveState).toBe("clean");
  });

  beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
  afterEach(() => { vi.useRealTimers(); setDraftDirty("d1", false); });

  it("zapis przechodzi saving → saved → idle", async () => {
    const doc = fakeDoc();
    const { persistence, txs } = fakePersistence();
    trackPersistence(doc, () => persistence);

    doc.change();
    expect(getSaveStatus().phase).toBe("saving");
    expect(hasUnsavedWork()).toBe(true);

    await tick();
    txs[0].oncomplete?.();
    await tick();
    expect(getSaveStatus().phase).toBe("saved");
    expect(hasUnsavedWork()).toBe(false);

    vi.advanceTimersByTime(2000);
    expect(getSaveStatus().phase).toBe("idle");
  });

  it("transakcja bez odpowiedzi kończy się błędem po limicie czasu, zamiast wisieć w „Zapisywanie…”", async () => {
    const doc = fakeDoc();
    const { persistence } = fakePersistence();
    trackPersistence(doc, () => persistence);

    doc.change();
    expect(getSaveStatus().phase).toBe("saving");

    vi.advanceTimersByTime(FLUSH_TIMEOUT_MS + 1);
    await tick();
    expect(getSaveStatus().phase).toBe("error");
    expect(hasUnsavedWork()).toBe(true);
  });

  it("błąd transakcji ustawia error i blokuje zamknięcie karty", async () => {
    const doc = fakeDoc();
    const { persistence, txs } = fakePersistence();
    trackPersistence(doc, () => persistence);

    doc.change();
    await tick();
    txs[0].error = new Error("QuotaExceededError");
    txs[0].onerror?.();
    await tick();
    expect(getSaveStatus().phase).toBe("error");
    expect(hasUnsavedWork()).toBe(true);

    // Błąd jest lepki: późniejszy udany zapis go nie zdejmuje.
    doc.change();
    await tick();
    txs[1].oncomplete?.();
    await tick();
    expect(getSaveStatus().phase).toBe("error");
  });

  it("baza milcząca przy starcie: błąd od razu, a po jej otwarciu znika", async () => {
    let open!: () => void;
    reportStorageDown(new Promise<void>((r) => { open = r; }));
    expect(getSaveStatus().phase).toBe("error");
    open();
    await tick();
    expect(getSaveStatus().phase).not.toBe("error");
    expect(getSaveStatus().pendingWrites).toBe(0);
  });

  it("niezatwierdzony szkic liczy się jako praca do zapisania", () => {
    expect(hasUnsavedWork()).toBe(getSaveStatus().phase === "error");
    setDraftDirty("d1", true);
    expect(getSaveStatus().dirtyDrafts).toBe(1);
    setDraftDirty("d1", false);
    expect(getSaveStatus().dirtyDrafts).toBe(0);
  });
});

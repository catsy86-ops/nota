import { afterEach, describe, expect, it, vi } from "vitest";
// eslint-disable-next-line no-restricted-imports -- test sprawdza prawdziwy dokument, nie warstwę notatek
import * as Y from "yjs";
import { getSaveStatus, trackPersistence } from "@/lib/saveStatus";

/**
 * Audyt 2026-12-25: y-indexeddb zapisuje w osobnej transakcji i nie zgłasza jej wycofania (brak miejsca).
 * Baza jest prawdziwa (fake-indexeddb), a zapis biblioteki naśladuje słuchacz niżej.
 */
const openDb = (name: string) => new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open(name, 1);
  req.onupgradeneeded = () => { req.result.createObjectStore("updates", { autoIncrement: true }); };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const stored = (db: IDBDatabase) => new Promise<Uint8Array[]>((resolve) => {
  const req = db.transaction("updates").objectStore("updates").getAll();
  req.onsuccess = () => resolve(req.result as Uint8Array[]);
});

async function setup(name: string) {
  const db = await openDb(name);
  const doc = new Y.Doc();
  const disk = { full: false };
  doc.on("update", (update: Uint8Array) => {
    const tx = db.transaction(["updates"], "readwrite");
    tx.objectStore("updates").add(update).onerror = (e) => e.preventDefault();
    if (disk.full) tx.abort();
  });
  // Ta sama baza oczami `trackPersistence`: przy pełnym dysku dopisanie treści też się wycofuje.
  const seen = {
    addEventListener: (type: "abort", fn: () => void) => db.addEventListener(type, fn),
    transaction: (stores: string[], mode: "readwrite") => {
      const tx = db.transaction(stores, mode);
      if (disk.full) vi.spyOn(tx, "objectStore").mockReturnValue({ add: () => tx.abort() } as unknown as IDBObjectStore);
      return tx;
    },
  };
  trackPersistence(doc, () => ({ db: seen, whenSynced: Promise.resolve() }), () => Y.encodeStateAsUpdate(doc));
  const reload = async () => {
    const copy = new Y.Doc();
    (await stored(db)).forEach((u) => Y.applyUpdate(copy, u));
    return copy.getMap("m").toJSON();
  };
  return { doc, disk, reload };
}

describe("saveStatus: wycofany zapis (brak miejsca)", () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("po jednym wycofanym zapisie dopisuje cały stan, więc nic nie ginie", async () => {
    const { doc, disk, reload } = await setup("quota-1");
    disk.full = true;
    doc.getMap("m").set("a", 1);
    disk.full = false;
    await vi.waitFor(() => expect(getSaveStatus().phase).toBe("saved"));
    doc.getMap("m").set("b", 2);
    await vi.waitFor(() => expect(getSaveStatus().pendingWrites).toBe(0));
    expect(await reload()).toEqual({ a: 1, b: 2 });
  });

  it("gdy miejsca dalej nie ma, pokazuje błąd zamiast „Zapisano”, a po zwolnieniu miejsca nadrabia", async () => {
    const { doc, disk, reload } = await setup("quota-2");
    disk.full = true;
    doc.getMap("m").set("a", 1);
    await vi.waitFor(() => expect(getSaveStatus().phase).toBe("error"));
    disk.full = false;
    doc.getMap("m").set("b", 2);
    await vi.waitFor(() => expect(getSaveStatus().phase).toBe("saved"));
    expect(await reload()).toEqual({ a: 1, b: 2 });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createYjsStore, readDocState } from "@/lib/yjsStore";
import { createPrivateNotes } from "@/lib/privateNotes";
import { createVersionsStore } from "@/lib/versionsStore";
import { compareSnapshot, exposedNotes } from "@/lib/snapshotRestore";
import { mergeCurrentVault } from "@/lib/yjs/docFile";
import { requestDocReplace, type ReplaceDeps } from "@/lib/docReplace";
import { logNotify, readNotifyLog } from "@/lib/push/history";
import { readSeenPrivate, startPrivateTraces, sweepPrivateTraces } from "./traces";
import { getActionHistorySnapshot, pushAction } from "@/lib/actionHistory";
import { setRegistrySource } from "@/lib/formatSchema";
import type { Note } from "@/lib/types/note";

// Audyt OWASP 2026-12-24: notatka była jawna, potem trafiła do skarbca — jej jawne ślady nie mogą zostać.
const PW = "hasło-do-testów-12345";
const note = (id: string, over: Partial<Note> = {}): Note => ({
  id, title: `Tytuł ${id}`, content: `Treść ${id}`, color: "default", pinned: false, archived: false, trashed: false,
  trashedAt: null, labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null,
  order: 0, createdAt: 1_000, updatedAt: 1_000, ...over,
});
function device() {
  const store = createYjsStore(`traces-${crypto.randomUUID()}`);
  const versions = createVersionsStore(`traces.versions.${crypto.randomUUID()}.`);
  const pn = createPrivateNotes(store, { iterations: 1000, minIterations: 1000, writeDelayMs: 5, versions });
  return { store, versions, pn };
}
const has = (store: ReturnType<typeof device>["store"], text: string) => new TextDecoder().decode(store.encodeSyncState()).includes(text);

beforeEach(() => {
  localStorage.clear();
  const cache = new Map<string, Response>();
  vi.stubGlobal("caches", { open: async () => ({ match: async (k: string) => cache.get(k)?.clone(), put: async (k: string, r: Response) => { cache.set(k, r); }, delete: async (k: string) => cache.delete(k) }) });
});

describe("aliasy i pola własne w skarbcu", () => {
  it("po zablokowaniu nie ma ich w dokumencie, po zdjęciu blokady wracają", async () => {
    const { store, pn } = device();
    store.upsertNote(note("a", { aliases: ["DawnyTytulAlias"], props: { pole: "WartoscPola" } }));
    expect(has(store, "DawnyTytulAlias")).toBe(true);
    await pn.setup(PW);
    expect(await pn.lockNote("a")).toEqual({ ok: true });
    expect(has(store, "DawnyTytulAlias")).toBe(false);
    expect(has(store, "WartoscPola")).toBe(false);
    await pn.lock();
    await pn.unlock(PW);
    expect(await pn.removeLock("a")).toBe(true);
    expect(store.projectNotes()[0]).toMatchObject({ aliases: ["DawnyTytulAlias"], props: { pole: "WartoscPola" } });
  });

  it("edycja treści zablokowanej notatki nie gubi ich, a zapis aliasu z zewnątrz nie trafia jawnie do dokumentu", async () => {
    const { store, pn } = device();
    store.upsertNote(note("a", { aliases: ["AliasA"] }));
    await pn.setup(PW);
    await pn.lockNote("a");
    store.patchNote("a", { content: "nowa treść", aliases: ["AliasJawny"] });
    await pn.flush();
    expect(has(store, "AliasJawny")).toBe(false);
    await pn.removeLock("a");
    expect(store.projectNotes()[0]).toMatchObject({ content: "nowa treść", aliases: ["AliasA"] });
  });

  it("notatka zablokowana starszą wersją: przy odblokowaniu jawne resztki przechodzą do szyfrogramu", async () => {
    const { store, pn } = device();
    store.upsertNote(note("a"));
    await pn.setup(PW);
    await pn.lockNote("a");
    const props = new Y.Map(); props.set("pole", "StaraWartosc");
    store.notesMap.get("a")!.set("aliases", ["StaryAlias"]);
    store.notesMap.get("a")!.set("props", props);
    await pn.lock();
    expect(has(store, "StaryAlias")).toBe(true);
    await pn.unlock(PW);
    // Pierwsze odblokowanie tylko dopisuje do szyfrogramu, drugie kasuje jawną postać.
    expect(has(store, "StaryAlias")).toBe(true);
    await pn.lock();
    await pn.unlock(PW);
    expect(has(store, "StaryAlias")).toBe(false);
    expect(has(store, "StaraWartosc")).toBe(false);
    await pn.removeLock("a");
    expect(store.projectNotes()[0]).toMatchObject({ title: "Tytuł a", aliases: ["StaryAlias"], props: { pole: "StaraWartosc" } });
  });
});

describe("ślady na innym urządzeniu", () => {
  it("blokada przysłana synchronizacją czyści historię wersji i tytuł w historii powiadomień", async () => {
    const a = device();
    const b = device();
    a.store.upsertNote(note("n"));
    Y.applyUpdateV2(b.store.doc, a.store.encodeSyncState());
    b.versions.add("n", "Tajny tytuł", "Tajna treść");
    await logNotify({ at: 1, src: "tab", ev: "shown", title: "Tajny tytuł", url: "/notatka/n" }, { at: 2, src: "tab", ev: "shown", title: "Inna", url: "/notatka/x" });
    const stop = startPrivateTraces(b.store, b.versions);
    await a.pn.setup(PW);
    await a.pn.lockNote("n");
    Y.applyUpdateV2(b.store.doc, a.store.encodeSyncState());
    expect(b.versions.get("n")).toEqual([]);
    await vi.waitFor(async () => expect((await readNotifyLog()).map((e) => e.title)).toEqual(["Przypomnienie z notatki prywatnej", "Inna"]), { timeout: 3000 });
    stop();
    b.versions.setBlocker(null);
    expect(b.versions.get("n")).toEqual([]);
    expect(readSeenPrivate().has("n")).toBe(true);
  });

  it("zdjęcie blokady usuwa identyfikator z listy", async () => {
    const { store, versions, pn } = device();
    store.upsertNote(note("a"));
    await pn.setup(PW);
    await pn.lockNote("a");
    await sweepPrivateTraces(store, versions);
    expect([...readSeenPrivate()]).toEqual(["a"]);
    await pn.removeLock("a");
    await sweepPrivateTraces(store, versions);
    expect([...readSeenPrivate()]).toEqual([]);
  });
});

describe("kopia dzienna a skarbiec", () => {
  it("notatka jawna w kopii, potem zablokowana i usunięta: bez odblokowania nie da się jej podejrzeć", async () => {
    const { store, versions, pn } = device();
    store.upsertNote(note("a"));
    store.upsertNote(note("zwykla"));
    const snap = readDocState(store.encodeSyncState());
    await pn.setup(PW);
    await pn.lockNote("a");
    await sweepPrivateTraces(store, versions);
    store.removeNote("a");
    store.removeNote("zwykla");
    await sweepPrivateTraces(store, versions);
    const cmp = (unlocked: boolean) => compareSnapshot(snap, store.projectNotes(), store.getVaultMeta(), unlocked, readSeenPrivate());
    expect(Object.fromEntries(cmp(false).deleted.map((i) => [i.note.id, [i.privacy, !!i.sealed]]))).toEqual({ a: ["locked", true], zwykla: ["plain", false] });
    expect(cmp(true).deleted.find((i) => i.note.id === "a")).toMatchObject({ privacy: "ok", sealed: true });
    expect(exposedNotes(cmp(false)).map((i) => i.note.id)).toEqual(["a"]);
  });

  it("przywrócenie całego dokumentu nie rusza, gdy pokazałoby notatki z zablokowanego skarbca", async () => {
    const calls: string[] = [];
    const deps = (exposes: boolean): ReplaceDeps => ({
      exposesPrivate: async () => exposes, saveBefore: async () => { calls.push("kopia"); return "x"; }, inGroup: () => false, leaveGroup: () => undefined,
      clearRelay: async () => undefined, writeIntent: () => { calls.push("zamiar"); return true; }, announce: () => undefined, reload: () => { calls.push("start"); },
    });
    await expect(requestDocReplace({ kind: "snapshot", file: "f", createdAt: 1 }, deps(true))).rejects.toThrow(/odblokuj skarbiec/i);
    expect(calls).toEqual([]);
    await requestDocReplace({ kind: "snapshot", file: "f", createdAt: 1 }, deps(false));
    expect(calls).toEqual(["kopia", "zamiar", "start"]);
  });
});

describe("aliasy i pola nie giną (przegląd 2026-12-24)", () => {
  const FUTURE = "futureContent";
  const sync = (from: ReturnType<typeof device>, to: ReturnType<typeof device>) => Y.applyUpdateV2(to.store.doc, from.store.encodeSyncState());

  it("wersja ze schematem 4 zdjęła blokadę: sprzątanie oddaje pola, a kolejna blokada ich nie gubi", async () => {
    for (const sweep of [true, false]) {
      const { store, versions, pn } = device();
      store.upsertNote(note("a", { aliases: ["X"], props: { pole: "P" } }));
      await pn.setup(PW);
      await pn.lockNote("a");
      await pn.removeLock("a");
      // Stan po starej wersji: pola z szyfrogramu odłożone, z notatki zniknęły.
      const y = store.notesMap.get("a")!;
      y.delete("aliases"); y.delete("props");
      y.set(FUTURE, JSON.stringify({ fields: { aliases: ["X"], props: { pole: "P" } }, inne: 1 }));
      if (sweep) {
        await sweepPrivateTraces(store, versions);
        expect(store.projectNotes()[0]).toMatchObject({ aliases: ["X"], props: { pole: "P" } });
        expect(y.get(FUTURE)).toBe('{"inne":1}');
      }
      await pn.lockNote("a");
      await pn.removeLock("a");
      expect(store.projectNotes()[0]).toMatchObject({ aliases: ["X"], props: { pole: "P" } });
    }
  });

  it("równoległa edycja z urządzenia bez pól w pamięci: po synchronizacji aliasy zostają, niezależnie od zwycięzcy", async () => {
    for (const [ca, cb] of [[1, 2], [2, 1]]) {
      const a = device(); const b = device();
      a.store.doc.clientID = ca; b.store.doc.clientID = cb;
      a.store.upsertNote(note("n"));
      await a.pn.setup(PW);
      await a.pn.lockNote("n");
      await a.pn.lock();
      a.store.notesMap.get("n")!.set("aliases", ["Resztka"]);
      sync(a, b);
      // B: sesja sprzed resztek — szyfrogram bez pól.
      b.store.notesMap.get("n")!.delete("aliases");
      await b.pn.unlock(PW);
      const c = device(); sync(a, c); // świeży odbiorca stanu z jawną resztką
      await a.pn.unlock(PW);
      c.store.patchNote("n", { content: "x" });
      sync(c, a); sync(a, c);
      await a.pn.lock(); await a.pn.unlock(PW);
      await a.pn.lock(); await a.pn.unlock(PW);
      await a.pn.removeLock("n");
      expect(a.store.projectNotes()[0].aliases).toEqual(["Resztka"]);
    }
  });

  it("jawne pola znikają dopiero, gdy każde urządzenie z rejestru zgłosiło się po ich zapisaniu w szyfrogramie", async () => {
    const { store, pn } = device();
    store.upsertNote(note("a"));
    await pn.setup(PW);
    await pn.lockNote("a");
    store.notesMap.get("a")!.set("aliases", ["Resztka"]);
    let at = Date.now();
    setRegistrySource(() => [{ schema: 5, at }]);
    try {
      for (let i = 0; i < 3; i++) { await pn.lock(); await pn.unlock(PW); }
      expect(has(store, "Resztka")).toBe(true);
      at = Date.now() + 2 * 3_600_000;
      await pn.lock(); await pn.unlock(PW);
      expect(store.leftoverFields("a")).toBeNull();
    } finally { setRegistrySource(() => []); }
    await pn.removeLock("a");
    expect(store.projectNotes()[0].aliases).toEqual(["Resztka"]);
  });

  it("niezapisana edycja przejmuje pola z nowszego szyfrogramu drugiego urządzenia", async () => {
    const a = device(); const b = device();
    a.store.upsertNote(note("n"));
    await a.pn.setup(PW);
    await a.pn.lockNote("n");
    sync(a, b);
    await b.pn.unlock(PW);
    await a.pn.lock();
    a.store.notesMap.get("n")!.set("aliases", ["Z-A"]);
    await a.pn.unlock(PW);
    b.store.patchNote("n", { content: "edycja B" });
    // Do B dociera sam szyfrogram A (z polami), zanim B zapisał swoją zmianę.
    b.store.notesMap.get("n")!.set("vault", a.store.getVault("n")!);
    await b.pn.flush();
    await b.pn.removeLock("n");
    expect(b.store.projectNotes()[0]).toMatchObject({ content: "edycja B", aliases: ["Z-A"] });
  });

  it("nowszy jawny alias i pole nie przegrywają ze starszymi z szyfrogramu", async () => {
    const { store, pn } = device();
    store.upsertNote(note("a", { aliases: ["X"], props: { pole: "stare", inne: "i" } }));
    await pn.setup(PW);
    await pn.lockNote("a");
    const props = new Y.Map(); props.set("pole", "nowe");
    store.notesMap.get("a")!.set("aliases", ["X", "NOWY"]);
    store.notesMap.get("a")!.set("props", props);
    for (let i = 0; i < 2; i++) { await pn.lock(); await pn.unlock(PW); }
    expect(has(store, "NOWY")).toBe(false);
    await pn.removeLock("a");
    expect(store.projectNotes()[0]).toMatchObject({ aliases: ["X", "NOWY"], props: { pole: "nowe", inne: "i" } });
  });
});

describe("przywrócenie całego dokumentu bez hasła", () => {
  it("pusta notatka w kopii nie blokuje", async () => {
    const { store, versions, pn } = device();
    store.upsertNote(note("a", { title: "", content: "" }));
    const snap = readDocState(store.encodeSyncState());
    await pn.setup(PW);
    await pn.lockNote("a");
    await sweepPrivateTraces(store, versions);
    expect(exposedNotes(compareSnapshot(snap, store.projectNotes(), store.getVaultMeta(), false, readSeenPrivate()))).toEqual([]);
  });

  it("wraca reszta, notatka prywatna zostaje zaszyfrowana i otwiera ją dzisiejsze hasło", async () => {
    const { store, pn } = device();
    store.upsertNote(note("tajna"));
    store.upsertNote(note("zwykla"));
    const snapshot = store.encodeSyncState();
    await pn.setup(PW);
    await pn.lockNote("tajna");
    await pn.lock();
    store.removeNote("zwykla");
    const merged = mergeCurrentVault(snapshot, store.encodeSyncState(), new Set(["tajna"]));
    expect(new TextDecoder().decode(merged)).not.toContain("Treść tajna");
    const after = device();
    Y.applyUpdateV2(after.store.doc, merged);
    expect(after.store.projectNotes().map((n) => [n.id, !!n.locked]).sort()).toEqual([["tajna", true], ["zwykla", false]]);
    await after.pn.unlock(PW);
    await after.pn.removeLock("tajna");
    expect(after.store.projectNotes().find((n) => n.id === "tajna")).toMatchObject({ title: "Tytuł tajna", content: "Treść tajna" });
  });

  it("prywatna w kopii, a dziś jawna, zostaje w dzisiejszej postaci", async () => {
    const { store, pn } = device();
    store.upsertNote(note("n"));
    await pn.setup(PW);
    await pn.lockNote("n");
    const snapshot = store.encodeSyncState();
    await pn.removeLock("n");
    store.patchNote("n", { content: "dzisiejsza" });
    const after = device();
    Y.applyUpdateV2(after.store.doc, mergeCurrentVault(snapshot, store.encodeSyncState(), new Set()));
    expect(after.store.projectNotes().map((n) => [n.id, n.content, !!n.locked])).toEqual([["n", "dzisiejsza", false]]);
  });

  it("wybór „bez notatek prywatnych” omija odmowę i wymienia na przygotowaną kopię", async () => {
    let file = "";
    const deps: ReplaceDeps = {
      exposesPrivate: async () => true, withCurrentVault: async () => "kopia-ze-skarbcem", saveBefore: async () => "x", inGroup: () => false, leaveGroup: () => undefined,
      clearRelay: async () => undefined, writeIntent: (i) => { file = i.kind === "snapshot" ? i.file : ""; return true; }, announce: () => undefined, reload: () => undefined,
    };
    await requestDocReplace({ kind: "snapshot", file: "f", createdAt: 1, keepVault: true }, deps);
    expect(file).toBe("kopia-ze-skarbcem");
  });
});

it("fragment i tytuł zablokowanej notatki znikają z Ostatnich akcji", async () => {
  const { store, versions, pn } = device();
  store.upsertNote(note("a"));
  pushAction({ kind: "archive", label: "Tytuł a", count: 1, preview: "Treść a", noteIds: ["a"] });
  await pn.setup(PW);
  await pn.lockNote("a");
  await sweepPrivateTraces(store, versions);
  expect(getActionHistorySnapshot()[0]).toMatchObject({ label: "Notatka prywatna", preview: undefined, noteIds: ["a"] });
  expect(localStorage.getItem("recent-actions")).not.toContain("Treść a");
});

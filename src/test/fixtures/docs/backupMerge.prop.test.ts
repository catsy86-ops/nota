import { beforeEach, describe, expect, it } from "vitest";
import fc from "fast-check";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as Y from "yjs";
import { SCHEMA_VERSION } from "@/lib/formatSchema";
import { MERGE_SECTIONS } from "@/lib/backup/sections";
import { buildFullBackup } from "@/lib/backup/build";
import { parseFullBackup } from "@/lib/backup/parse";
import { restoreFullBackup } from "@/lib/backup/merge";
import { clearAllStorage } from "@/lib/notesStore";
import { versionsStore } from "@/lib/versionsStore";
import { yjsStore } from "@/lib/yjsStore";
import { stable } from "@/test/convergence";
import type { Note } from "@/lib/types/note";

/**
 * 4.7 planu dopracowania: scalanie kopii JSON we **wszystkich** sekcjach działów, na danych wzorca bieżącej wersji
 * (`dzialy-<wersja>.update`). `merge.prop.test.ts` sprawdza losowo tylko Długi, Dietę i Trening. Tu: pusty telefon dostaje
 * z kopii dokładnie to, co w niej było, a telefon z danymi — tylko to, czego nie ma; własna zmiana wygrywa z kopią
 * (poza zapisanymi widokami, które kopia nadpisuje).
 */
const ALL = { versions: true, settings: true, achievements: true, shifts: true, study: true };
const SEP = "\u0001";
type Json = Record<string, unknown>;

const FIXTURE: Record<string, Json> = (() => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, new Uint8Array(readFileSync(resolve(process.cwd(), `src/test/fixtures/docs/dzialy-${SCHEMA_VERSION}.update`))));
  return Object.fromEntries([...doc.share.keys()].map((k) => [k, doc.getMap(k).toJSON()]));
})();
const canvas = { nodes: [{ id: "w1", type: "text", x: 0, y: 0, width: 200, height: 100, text: "Węzeł" }], edges: [] };
const view = { name: "Pilne", source: { kind: "all" }, query: "", layout: "list", sortKey: "updated", sortDir: "desc", groupBy: "none", filterColor: "all", filterLabel: "all", filterHasReminder: false, filterPriority: "high", tableHidden: [], createdAt: 1 };

/** Mapy działów scalanych z kopii → jedna zmiana, jaką mógł zrobić ten telefon po kopii (klucz i zmienione pole). */
const LOCAL_EDITS: Record<string, [key: string, edit: Json | number]> = {
  supplements: ["s1", { dose: "3 g" }],
  dietMeals: ["m1", { text: "Kefir" }],
  weightEntries: ["2025-10-06", { kg: 80 }],
  bodyMeasures: ["pas:2025-10-06", { cm: 87 }],
  trainingLog: ["t1", { note: "ciężko" }],
  trainingPlans: ["tp1", { name: "Dół" }],
  debts: ["d1", { amount: 5 }],
  debtPlans: ["rp1", { count: 6 }],
  debtProofs: ["d1", { ref: "e".repeat(64) }],
  views: ["v1", { name: "Moje" }],
  studyKits: [`k${SEP}z1`, { name: "Inny zestaw" }],
  studyPoints: [`p${SEP}budowa-1${SEP}p1`, { height: 60 }],
  studyMeasure: [`c${SEP}budowa-1${SEP}o1`, { loop: 0.5 }],
  plans: [`i${SEP}plan-1${SEP}i1`, { quantity: 9 }],
  studyBilling: [`d${SEP}budowa-1`, 99],
  studyVan: [`i${SEP}v1`, { min: 1 }],
  studyInvoiceStatus: [`fv1${SEP}sentAt`, 5],
  studyPricing: [`m${SEP}kolano 16`, 7],
  studyJobs: [`i${SEP}budowa-1${SEP}i1`, { price: 1 }],
};
/** Mapy bez losowej zmiany: faktura jest niezmienna, a reszta to pojedyncze znaczniki albo pola klienta (jeden klucz na pole). */
const OTHER_MAPS = ["supplementLog", "dietMeta", "dietFavorites", "trainingMeta", "studyEntryCheck", "studyInvoices", "clients"];
/** Rzeczy, które scalanie zapisuje inaczej bez zmiany treści: czas ostatniej zmiany zlecenia (w kopii jest w samym zleceniu)
 *  i jego odcisk `sig`, którego starszy zapis nie ma, oraz liczba porządkowa zestawu (kolejność sprawdza porównanie sekcji kopii). */
const plainKit = (v: unknown) => { const { order: _o, ...rest } = v as Json; return rest; };
const plainJob = (v: unknown) => { if (!v || typeof v !== "object") return v; const { sig: _s, ...rest } = v as Json; return rest; };
const MAPS = [...Object.keys(LOCAL_EDITS), ...OTHER_MAPS];

/** Pierwsza różnica na mapę — sama nierówność dwóch dużych obiektów nic nie mówi. */
const diff = (got: Record<string, Json>, want: Record<string, Json>) => MAPS.flatMap((m) => [...new Set([...Object.keys(got[m]), ...Object.keys(want[m])])]
  .filter((k) => stable(got[m][k]) !== stable(want[m][k])).map((k) => `${m}/${k.replaceAll(SEP, "|")}: ${stable(got[m][k])} zamiast ${stable(want[m][k])}`));
const read = () => Object.fromEntries(MAPS.map((m) => {
  const entries = Object.entries(yjsStore.doc.getMap(m).toJSON() as Json);
  if (m === "studyJobs") return [m, Object.fromEntries(entries.filter(([k]) => !k.startsWith(`c${SEP}`)).map(([k, v]) => [k, plainJob(v)]))];
  if (m === "studyKits") return [m, Object.fromEntries(entries.map(([k, v]) => [k, k === "own" ? v : plainKit(v)]))];
  return [m, Object.fromEntries(entries)];
}));
const clear = (maps: readonly string[]) => yjsStore.doc.transact(() => {
  for (const m of maps) { const map = yjsStore.doc.getMap(m); for (const k of [...map.keys()]) map.delete(k); }
});
const note = (id: string, over: Partial<Note> = {}): Note => ({
  id, title: id, content: `Treść ${id}`, color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 1, updatedAt: 1, ...over,
} as Note);

async function seed() {
  localStorage.clear();
  await clearAllStorage();
  await yjsStore.resetForTests();
  versionsStore.replaceAll([]);
  yjsStore.doc.transact(() => {
    for (const m of MAPS) for (const [k, v] of Object.entries(FIXTURE[m] ?? {})) yjsStore.doc.getMap(m).set(k, v);
    // Własne ćwiczenie ma osobny test niżej (znaleziony błąd), więc tu jego wpisu i pozycji w planie nie ma.
    yjsStore.doc.getMap("trainingLog").delete("t2");
    yjsStore.doc.getMap("trainingPlans").set("tp1", { ...(FIXTURE.trainingPlans.tp1 as Json), exerciseIds: ["biceps-uginanie"] });
    yjsStore.doc.getMap("views").set("v1", view);
    // Pomiary instalacji są nowsze niż wzorzec tej wersji (mapa doszła bez podniesienia `SCHEMA_VERSION`).
    yjsStore.doc.getMap("studyMeasure").set(`c${SEP}budowa-1${SEP}o1`, { id: "o1", order: 1, name: "Gniazda kuchnia", protection: "B16", iso: 500, isoOver: true, loop: 0.42, verdict: "ok" });
    yjsStore.doc.getMap("studyMeasure").set(`h${SEP}budowa-1`, { date: "2026-12-24", person: "Osoba A", license: "E/1", meter: "Miernik 1" });
  });
  const { mergeCanvasesDump } = await import("@/lib/canvas/store");
  mergeCanvasesDump([{ id: "kanwa-1", name: "Kanwa", createdAt: 1, updatedAt: 1, ...canvas }]);
  // `n1` niesie przypomnienie o treningu: bez tej notatki scalanie je pomija.
  yjsStore.upsertNote(note("n1", { labels: ["dom"] }));
}
const backupText = async () => JSON.stringify(await buildFullBackup());
const sections = (text: string) => { const b = JSON.parse(text) as Json; return Object.fromEntries(MERGE_SECTIONS.map((s) => [s.key, JSON.parse(b[s.key] as string) as unknown])); };

beforeEach(seed, 30_000);

describe("scalanie kopii we wszystkich działach (4.7)", () => {
  it("wzorzec wypełnia każdą sekcję scalaną — nowy dział musi dostać dane w teście", async () => {
    const empty = (v: unknown): boolean => v === null || v === false || v === "" || (typeof v === "object" && Object.values(v as object).every(empty));
    expect(Object.entries(sections(await backupText())).filter(([, v]) => empty(v)).map(([k]) => k)).toEqual([]);
  }, 30_000);

  it("pusty telefon: po przywróceniu mapy i kolejna kopia są takie same jak przed", async () => {
    const before = read();
    const text = await backupText();
    await yjsStore.resetForTests();
    expect((await restoreFullBackup(await parseFullBackup(text), ALL)).failed).toEqual([]);
    expect(diff(read(), before)).toEqual([]);
    expect(sections(await backupText())).toEqual(sections(text));
  }, 30_000);

  it("telefon z danymi: braki wracają z kopii, własne zmiany zostają, drugie przywrócenie nic nie zmienia", async () => {
    const edits = Object.keys(LOCAL_EDITS);
    const scenario = fc.record({
      wiped: fc.subarray(MAPS.filter((m) => m !== "debts")),
      edited: fc.subarray(edits),
      notes: fc.uniqueArray(fc.constantFrom("n1", "lokalna", "druga"), { maxLength: 3 }),
    });
    await fc.assert(fc.asyncProperty(scenario, async ({ wiped, edited, notes }) => {
      await seed();
      const want = read();
      const backup = await parseFullBackup(await backupText());
      clear(wiped);
      yjsStore.doc.transact(() => {
        for (const m of edited) {
          const [key, edit] = LOCAL_EDITS[m];
          const prev = want[m][key];
          expect(prev, `${m}: brak klucza ${key} we wzorcu`).toBeDefined();
          const next = typeof edit === "number" ? edit : { ...(prev as Json), ...edit };
          yjsStore.doc.getMap(m).set(key, next);
          // Widoki to jedyny wyjątek: `mergeViewsDump` z założenia nadpisuje widok o tym samym id.
          if (m !== "views") want[m] = { ...want[m], [key]: next };
        }
      });
      for (const id of notes) yjsStore.upsertNote(note(id, { content: "zmiana po kopii", labels: ["lokalna"] }));
      yjsStore.addLabel("po-kopii");

      expect((await restoreFullBackup(backup, ALL)).failed).toEqual([]);
      const once = read();
      expect(diff(once, want)).toEqual([]);
      // Notatki i etykiety kopia zastępuje, nie scala.
      expect(yjsStore.projectNotes().map((n) => [n.id, n.content, n.labels])).toEqual([["n1", "Treść n1", ["dom"]]]);
      expect(yjsStore.projectLabels()).toEqual(["dom"]);
      await restoreFullBackup(backup, ALL);
      expect(read()).toEqual(once);
    }), { numRuns: 15, seed: 47 });
  }, 60_000);

  /** Przywraca kopię tego telefonu na pustym telefonie. */
  async function moveToNewPhone() {
    const text = await backupText();
    await yjsStore.resetForTests();
    await restoreFullBackup(await parseFullBackup(text), ALL);
  }

  // Znaleziony błąd (4.7): `yTraining.dump()` nie zapisuje własnych ćwiczeń, a `cleanEntry` odrzuca wpis z nieznanym ćwiczeniem —
  // na nowym telefonie znika ćwiczenie i cała jego historia, bez słowa w raporcie. Naprawione 2026-12-24.
  it("własne ćwiczenie i jego treningi przechodzą z kopią na nowy telefon", async () => {
    yjsStore.doc.transact(() => {
      yjsStore.doc.getMap("trainingExercises").set("wlasne-1", FIXTURE.trainingExercises["wlasne-1"]);
      yjsStore.doc.getMap("trainingLog").set("t2", FIXTURE.trainingLog.t2);
    });
    await moveToNewPhone();
    expect(Object.keys(yjsStore.doc.getMap("trainingExercises").toJSON())).toEqual(["wlasne-1"]);
    expect(yjsStore.doc.getMap("trainingLog").has("t2")).toBe(true);
  }, 30_000);

  const WC = `k${SEP}kit-wc`;
  // Znaleziony błąd (4.7): `yKits.mergeDump` woła `adopt()` przed scalaniem, więc na pustym telefonie przykładowe zestawy są już „zajęte”
  // i poprawka użytkownika z kopii nie wchodzi. Naprawione 2026-12-24.
  it("poprawiony przykładowy zestaw przechodzi z kopią na nowy telefon", async () => {
    yjsStore.doc.getMap("studyKits").set(WC, { ...(FIXTURE.studyKits[WC] as Json), name: "WC po mojemu" });
    await moveToNewPhone();
    expect(yjsStore.doc.getMap("studyKits").get(WC)).toMatchObject({ name: "WC po mojemu" });
  }, 30_000);

  // Ta sama przyczyna: usunięty przykładowy zestaw wraca.
  it("usunięty przykładowy zestaw nie wraca po przywróceniu na nowym telefonie", async () => {
    yjsStore.doc.getMap("studyKits").delete(WC);
    await moveToNewPhone();
    expect(yjsStore.doc.getMap("studyKits").has(WC)).toBe(false);
  }, 30_000);
});

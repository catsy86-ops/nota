import { beforeEach, describe, expect, it } from "vitest";
import fc from "fast-check";
import * as Y from "yjs";
import { runScript, type ConvergenceDomain, type Step } from "@/test/convergence";
import { createImageStore, GC_GRACE_MS, type ImageStore } from "./imageStore";
import { imageEmbedLine } from "./imageEmbeds";
import { createYjsStore, type YjsStore } from "./yjsStore";
import type { Attachment } from "./attachments";
import type { Note } from "@/lib/types/note";

/**
 * D-Z1 (krok 2.4): POMIAR, co ginie, gdy dwa telefony bez łączności zmieniają listę tej samej notatki. `labels`,
 * `imageHashes` i `attachments` to jedna wartość pod kluczem `Y.Map`, więc przy zmianie po obu stronach zostaje cała
 * tablica jednego telefonu, a druga przepada.
 *
 * Testy z „UTRATA” w nazwie opisują obecny stan, który jest stratą danych, a nie pożądane zachowanie. Po naprawie mają
 * paść i trzeba je wtedy zmienić na „zostaje jedno i drugie”.
 *
 * Każda sytuacja idzie dwa razy, z zamienionymi rolami: o tym, kto wygrywa, decyduje identyfikator klienta Yjs, nie zegar.
 * `runScript` sprawdza przy okazji W1–W3: oba telefony i świeżo otwarty magazyn widzą to samo.
 */

const ID = "n";
const BRIDGE = Symbol("bridge");
type Act = (store: YjsStore) => void;

const base = (over: Partial<Note>): Note => ({
  id: ID, title: "Budowa", content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 1, updatedAt: 1, ...over,
} as Note);

const read = (s: YjsStore): Note => {
  const n = s.projectNotes().find((x) => x.id === ID);
  if (!n) throw new Error("brak notatki");
  return n;
};

// Zapisy jak w interfejsie: cała nowa lista policzona z tego, co widzi dany telefon (`NoteCardActions`, `useNoteImages`).
const addLabel = (l: string): Act => (s) => { s.addLabel(l); s.patchNote(ID, { labels: [...read(s).labels, l] }); };
const dropLabel = (l: string): Act => (s) => s.patchNote(ID, { labels: read(s).labels.filter((x) => x !== l) });
const addImage = (h: string): Act => (s) => s.patchNote(ID, { images: [...read(s).images, h] });
const dropImage = (h: string): Act => (s) => s.patchNote(ID, { images: read(s).images.filter((x) => x !== h) });
const orderImages = (...hs: string[]): Act => (s) => s.patchNote(ID, { images: hs });
const setContent = (v: string): Act => (s) => s.patchNote(ID, { content: v });
const addFile = (a: Attachment): Act => (s) => s.patchNote(ID, { attachments: [...(read(s).attachments ?? []), a] });

let seq = 0;

interface Outcome { note: Note; labelList: string[]; stores: YjsStore[] }

/** Wspólny początek → `a` na telefonie 0 i `b` na telefonie 1 bez łączności (`between`: z wymianą po `a`) → scalenie. */
function merge(start: Partial<Note>, a: Act, b: Act, opts: { images?: ImageStore[]; between?: boolean } = {}): Outcome {
  const stores: YjsStore[] = [];
  const domain: ConvergenceDomain<YjsStore, Act> = {
    name: "listy notatki",
    create: (doc) => {
      const store = createYjsStore(`conv-lists-${seq++}`, opts.images?.[stores.length]);
      store.doc.clientID = doc.clientID;
      Y.applyUpdate(store.doc, Y.encodeStateAsUpdate(doc), BRIDGE);
      store.doc.on("update", (u: Uint8Array, origin: unknown) => { if (origin !== BRIDGE) Y.applyUpdate(doc, u); });
      doc.on("update", (u: Uint8Array, origin: unknown) => {
        if (typeof origin === "symbol" && origin.description === "convergence-remote") Y.applyUpdate(store.doc, u, BRIDGE);
      });
      stores.push(store);
      return store;
    },
    ops: () => fc.constant<Act>(() => undefined),
    apply: (s, act) => act(s),
    project: (s) => ({ notes: s.projectNotes(), labels: s.projectLabels(), text: s.getNoteText(ID)?.toString() }),
  };
  const steps: Step<Act>[] = [
    { k: "op", d: 0, op: (s) => { for (const l of start.labels ?? []) s.addLabel(l); s.upsertNote(base(start)); } },
    { k: "sync", from: 0, to: 1 },
    { k: "op", d: 0, op: a },
    ...(opts.between ? [{ k: "sync", from: 0, to: 1 } as const] : []),
    { k: "op", d: 1, op: b },
  ];
  expect(runScript(domain, steps)).toEqual({ ok: true });
  return { note: read(stores[0]), labelList: stores[0].projectLabels(), stores };
}

/** Wynik pola w obu ustawieniach ról; po scaleniu wygrywa raz jeden, raz drugi zapis. */
function bothWays<T>(start: Partial<Note>, a: Act, b: Act, pick: (n: Note) => T): T[] {
  return [pick(merge(start, a, b).note), pick(merge(start, b, a).note)];
}

/** Dokładnie dwa wyniki, po jednym na ustawienie ról — kolejność bez znaczenia. */
function expectOneOfEach<T>(got: T[], one: T, other: T) {
  expect(got).toHaveLength(2);
  expect(got).toContainEqual(one);
  expect(got).toContainEqual(other);
}

const P1 = "1".repeat(64), P2 = "2".repeat(64), A = "a".repeat(64), B = "b".repeat(64);
const labels = (n: Note) => n.labels;
const images = (n: Note) => n.images;

describe("etykiety notatki zmienione na dwóch telefonach naraz (D-Z1)", () => {
  it("UTRATA: różne etykiety dodane po obu stronach — zostaje tylko jedna z dwóch", () => {
    expectOneOfEach(bothWays({ labels: ["dom"] }, addLabel("pilne"), addLabel("budowa"), labels), ["dom", "pilne"], ["dom", "budowa"]);
  });

  it("zgubiona etykieta zostaje na liście etykiet aplikacji, tylko notatka jej nie ma", () => {
    const { note, labelList } = merge({ labels: ["dom"] }, addLabel("pilne"), addLabel("budowa"));
    expect(note.labels).toHaveLength(2);
    expect(labelList).toEqual(expect.arrayContaining(["dom", "pilne", "budowa"]));
  });

  it("UTRATA: dodanie po jednej, usunięcie po drugiej — ginie dodana etykieta albo wraca usunięta", () => {
    expectOneOfEach(bothWays({ labels: ["dom"] }, addLabel("pilne"), dropLabel("dom"), labels), ["dom", "pilne"], []);
  });

  it("ta sama etykieta dodana po obu stronach — jest raz, nic nie ginie", () => {
    expect(bothWays({ labels: ["dom"] }, addLabel("pilne"), addLabel("pilne"), labels)).toEqual([["dom", "pilne"], ["dom", "pilne"]]);
  });

  it("wymiana pomiędzy zmianami — zostają obie etykiety", () => {
    expect(merge({ labels: ["dom"] }, addLabel("pilne"), addLabel("budowa"), { between: true }).note.labels).toEqual(["dom", "pilne", "budowa"]);
  });
});

describe("zdjęcia notatki zmienione na dwóch telefonach naraz (D-Z1)", () => {
  it("UTRATA: różne zdjęcia dodane do galerii po obu stronach — zostaje tylko jedno z dwóch", () => {
    expectOneOfEach(bothWays({ images: [P1] }, addImage(A), addImage(B), images), [P1, A], [P1, B]);
  });

  it("UTRATA: dodanie po jednej, usunięcie po drugiej — ginie dodane zdjęcie albo wraca usunięte", () => {
    expectOneOfEach(bothWays({ images: [P1] }, addImage(A), dropImage(P1), images), [P1, A], []);
  });

  it("różna kolejność po obu stronach — zostaje jedna z nich, żadne zdjęcie nie ginie", () => {
    expectOneOfEach(bothWays({ images: [P1, P2, A] }, orderImages(A, P1, P2), orderImages(P2, P1, A), images), [A, P1, P2], [P2, P1, A]);
  });

  it("UTRATA: zmiana kolejności po jednej, dodanie po drugiej — ginie dodane zdjęcie albo nowa kolejność", () => {
    expectOneOfEach(bothWays({ images: [P1, P2] }, orderImages(P2, P1), addImage(A), images), [P2, P1], [P1, P2, A]);
  });

  it("UTRATA: różne załączniki dodane po obu stronach — zostaje tylko jeden (ten sam mechanizm)", () => {
    const pdf = (hash: string, name: string): Attachment => ({ hash, name, size: 10, type: "application/pdf" });
    const names = (n: Note) => (n.attachments ?? []).map((a) => a.name);
    expectOneOfEach(bothWays({}, addFile(pdf(A, "a.pdf")), addFile(pdf(B, "b.pdf")), names), ["a.pdf"], ["b.pdf"]);
  });
});

describe("zmiany różnych pól tej samej notatki — nic nie może zginąć", () => {
  it.each<[string, Act, Partial<Note>]>([
    ["etykieta", addLabel("pilne"), { labels: ["pilne"] }],
    ["zdjęcie", addImage(A), { images: [A] }],
  ])("%s po jednej stronie, treść po drugiej — zostaje jedno i drugie", (_name, act, kept) => {
    for (const note of bothWays({ content: "kupić" }, act, setContent("kupić rury"), (n) => n)) {
      expect(note).toMatchObject({ content: "kupić rury", ...kept });
    }
  });

  it("etykieta po jednej stronie, zdjęcie po drugiej — zostaje jedno i drugie", () => {
    for (const note of bothWays({}, addLabel("pilne"), addImage(A), (n) => n)) expect(note).toMatchObject({ labels: ["pilne"], images: [A] });
  });
});

describe("plik zdjęcia, którego odwołanie zginęło przy scaleniu (D-Z1)", () => {
  let phones: ImageStore[];
  let photos: string[];

  beforeEach(async () => {
    phones = [createImageStore(`conv-lists-img-${seq++}`), createImageStore(`conv-lists-img-${seq++}`)];
    // Każdy telefon ma na dysku tylko swoje zdjęcie.
    photos = await Promise.all(phones.map((p, i) => p.putBytes(new Uint8Array([i, 1, 2, 3]), "image/png")));
  });

  const sweep = (d: number, stores: YjsStore[], now: number) => phones[d].collectGarbage(stores[d].referencedImages(), now);

  it("UTRATA NA DOBRE: zdjęcia z galerii nie wyśle żaden telefon, a jedyny egzemplarz kasuje sprzątanie po 7 dniach", async () => {
    const { note, stores } = merge({}, addImage(photos[0]), addImage(photos[1]), { images: phones });
    expect(note.images).toHaveLength(1);
    const lost = photos.findIndex((p) => !note.images.includes(p));
    expect(stores[0].syncableRefs().has(photos[lost])).toBe(false);
    expect(stores[1].syncableRefs().has(photos[lost])).toBe(false);
    expect(phones[1 - lost].has(photos[lost])).toBe(false);

    expect(await sweep(lost, stores, Date.now())).toBe(0); // w karencji plik jeszcze leży, ale żaden widok go nie pokazuje
    expect(phones[lost].has(photos[lost])).toBe(true);
    expect(await sweep(lost, stores, Date.now() + GC_GRACE_MS + 1000)).toBe(1);
    expect(phones[lost].has(photos[lost])).toBe(false);
  });

  it("zdjęcia wklejone w treść ocaleją: linia zostaje w tekście, więc plik jest wysyłany i nie jest sprzątany", async () => {
    // Jak `addImages` z miejscem wstawienia: klucz do listy i linia do treści.
    const paste = (h: string): Act => (s) => { addImage(h)(s); setContent(`${read(s).content}\n${imageEmbedLine(h, "png")}\n`)(s); };
    const { note, stores } = merge({ content: "Budowa" }, paste(photos[0]), paste(photos[1]), { images: phones });
    expect(note.images).toHaveLength(1); // z listy jedno wypada tak samo
    for (const d of [0, 1]) {
      expect(note.content).toContain(imageEmbedLine(photos[d], "png"));
      expect(stores[d].syncableRefs()).toEqual(new Set(photos));
      expect(await sweep(d, stores, Date.now() + GC_GRACE_MS + 1000)).toBe(0);
      expect(phones[d].has(photos[d])).toBe(true);
    }
  });
});

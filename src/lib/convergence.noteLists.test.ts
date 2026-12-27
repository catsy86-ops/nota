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
 * tablica jednego telefonu. Zdjęcia i załączniki mają dlatego także własne klucze (`yjs/noteFiles.ts`) i nic z nich nie
 * ginie; etykiety zostały po staremu.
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
  it("różne zdjęcia dodane do galerii po obu stronach — zostają oba", () => {
    for (const got of bothWays({ images: [P1] }, addImage(A), addImage(B), images)) {
      expect(got[0]).toBe(P1);
      expect([...got].sort()).toEqual([P1, A, B].sort());
    }
  });

  it("dodanie po jednej, usunięcie po drugiej — zostaje dodane, a usunięte nie wraca", () => {
    expect(bothWays({ images: [P1] }, addImage(A), dropImage(P1), images)).toEqual([[A], [A]]);
  });

  it("różna kolejność po obu stronach — zostaje jedna z nich, żadne zdjęcie nie ginie", () => {
    expectOneOfEach(bothWays({ images: [P1, P2, A] }, orderImages(A, P1, P2), orderImages(P2, P1, A), images), [A, P1, P2], [P2, P1, A]);
  });

  it("zmiana kolejności po jednej, dodanie po drugiej — zdjęcie zostaje, kolejność może wrócić do starej", () => {
    expectOneOfEach(bothWays({ images: [P1, P2] }, orderImages(P2, P1), addImage(A), images), [P2, P1, A], [P1, P2, A]);
  });

  it("różne załączniki dodane po obu stronach — zostają oba, z nazwami", () => {
    const pdf = (hash: string, name: string): Attachment => ({ hash, name, size: 10, type: "application/pdf" });
    const names = (n: Note) => (n.attachments ?? []).map((a) => a.name);
    for (const got of bothWays({}, addFile(pdf(A, "a.pdf")), addFile(pdf(B, "b.pdf")), names)) expect([...got].sort()).toEqual(["a.pdf", "b.pdf"]);
    const drop: Act = (s) => s.patchNote(ID, { attachments: [] });
    expect(bothWays({ attachments: [pdf(P1, "stary.pdf")] }, addFile(pdf(A, "a.pdf")), drop, names)).toEqual([["a.pdf"], ["a.pdf"]]);
  });

  it("usunięte zdjęcie da się dodać ponownie, a „Cofnij” oddaje je na dawne miejsce", () => {
    const { note, stores } = merge({ images: [P1, P2] }, dropImage(P1), addImage(A));
    expect(note.images).toEqual([P2, A]);
    stores[0].patchNote(ID, { images: [P1, P2, A] });
    expect(read(stores[0]).images).toEqual([P1, P2, A]);
  });

  it("starsza wersja zapisuje samą listę: jej nowe zdjęcie widać, a nasze dodane równolegle nie ginie", () => {
    const oldAdd = (h: string): Act => (s) => { const y = s.doc.getMap<Y.Map<unknown>>("notes").get(ID)!; s.doc.transact(() => y.set("imageHashes", [...(y.get("imageHashes") as string[]), h])); };
    const old = merge({ images: [P1] }, oldAdd(A), () => undefined).note.images;
    expect(old).toEqual([P1, A]);
    for (const got of bothWays({ images: [P1] }, addImage(A), oldAdd(B), images)) expect(got).toEqual(expect.arrayContaining([P1, A]));
  });

  it("zdjęcie usunięte tutaj i dodane ponownie w starszej wersji widać, a kolejny zapis go nie gubi", () => {
    const { note, stores: [s] } = merge({ images: [P1, P2] }, dropImage(P1), (o) => { const y = o.doc.getMap<Y.Map<unknown>>("notes").get(ID)!; y.set("imageHashes", [P2, P1]); }, { between: true });
    expect(note.images).toEqual([P2, P1]);
    addImage(A)(s);
    expect(read(s).images).toEqual([P2, P1, A]);
    dropImage(P1)(s);
    expect(read(s).images).toEqual([P2, A]);
  });

  it("ponad 200 zdjęć po scaleniu: usunięcie jednego nie rusza tych, których już nie widać", () => {
    const many = (from: number, n: number) => Array.from({ length: n }, (_, i) => (from + i).toString(16).padStart(64, "0"));
    const add = (hs: string[]): Act => (s) => s.patchNote(ID, { images: [...read(s).images, ...hs] });
    const { note, stores: [s] } = merge({ images: many(1, 190) }, add(many(1000, 10)), add(many(2000, 10)));
    expect(note.images).toHaveLength(200);
    dropImage(many(1, 1)[0])(s);
    expect(s.referencedImages().size).toBe(209);
    expect(read(s).images).toHaveLength(200);
  });

  it("po zablokowaniu notatki w dokumencie nie zostają nazwy ani klucze plików", () => {
    const { stores: [s] } = merge({}, addFile({ hash: A, name: "umowa.pdf", size: 1, type: "" }), addImage(B));
    s.patchNote(ID, { images: [], attachments: [] });
    expect(s.lockNote(ID, "x")).toBe(true);
    expect([...s.doc.getMap<Y.Map<unknown>>("notes").get(ID)!.keys()].filter((k) => /^(img|att)(:|List)/.test(k))).toEqual([]);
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

describe("pliki zdjęć po scaleniu (D-Z1)", () => {
  let phones: ImageStore[];
  let photos: string[];

  beforeEach(async () => {
    phones = [createImageStore(`conv-lists-img-${seq++}`), createImageStore(`conv-lists-img-${seq++}`)];
    // Każdy telefon ma na dysku tylko swoje zdjęcie.
    photos = await Promise.all(phones.map((p, i) => p.putBytes(new Uint8Array([i, 1, 2, 3]), "image/png")));
  });

  const sweep = (d: number, stores: YjsStore[], now: number) => phones[d].collectGarbage(stores[d].referencedImages(), now);

  it("zdjęcia z galerii: oba są wysyłane i żadnego nie kasuje sprzątanie", async () => {
    const { note, stores } = merge({}, addImage(photos[0]), addImage(photos[1]), { images: phones });
    expect([...note.images].sort()).toEqual([...photos].sort());
    for (const d of [0, 1]) {
      expect(stores[d].syncableRefs()).toEqual(new Set(photos));
      expect(await sweep(d, stores, Date.now() + GC_GRACE_MS + 1000)).toBe(0);
      expect(phones[d].has(photos[d])).toBe(true);
    }
  });

  it("usunięte zdjęcie sprząta się po karencji", async () => {
    const { stores } = merge({ images: [photos[0]] }, dropImage(photos[0]), addImage(photos[1]), { images: phones });
    expect(await sweep(0, stores, Date.now() + GC_GRACE_MS + 1000)).toBe(1);
  });

  it("zdjęcia wklejone w treść ocaleją: linia zostaje w tekście, więc plik jest wysyłany i nie jest sprzątany", async () => {
    // Jak `addImages` z miejscem wstawienia: klucz do listy i linia do treści.
    const paste = (h: string): Act => (s) => { addImage(h)(s); setContent(`${read(s).content}\n${imageEmbedLine(h, "png")}\n`)(s); };
    const { note, stores } = merge({ content: "Budowa" }, paste(photos[0]), paste(photos[1]), { images: phones });
    expect(note.images).toHaveLength(2);
    for (const d of [0, 1]) {
      expect(note.content).toContain(imageEmbedLine(photos[d], "png"));
      expect(stores[d].syncableRefs()).toEqual(new Set(photos));
      expect(await sweep(d, stores, Date.now() + GC_GRACE_MS + 1000)).toBe(0);
      expect(phones[d].has(photos[d])).toBe(true);
    }
  });
});

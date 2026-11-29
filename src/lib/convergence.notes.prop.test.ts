import { describe, expect, it } from "vitest";
import fc from "fast-check";
import * as Y from "yjs";
import { convergenceProperty, convergenceRuns, runScript, type ConvergenceDomain, type Step } from "@/test/convergence";
import { createYjsStore, type YjsStore } from "./yjsStore";
import type { Folder, Note } from "@/lib/types/note";

/**
 * Z-17.9 §3.1: zbieżność notatek (`yjsStore.ts`) — notatki, foldery i etykiety. Magazyn tworzy własny `Y.Doc`, więc replika z pomocnika
 * jest z nim połączona mostkiem: lokalne aktualizacje magazynu idą do dokumentu repliki (i dalej do kolejek), a cudze z kolejek
 * wracają do magazynu. Projekcja = notatki po id (z treścią równą `getNoteText`), foldery, etykiety. Przebiegów mniej niż domyślnie
 * (magazyn jest ciężki: osobne IndexedDB na replikę).
 */

const BRIDGE = Symbol("bridge");
type Store = YjsStore;
type Op =
  | { k: "create"; id: string; title: string; folderId: string | null }
  | { k: "title"; id: string; v: string }
  | { k: "content"; id: string; v: string }
  | { k: "pinned"; id: string; v: boolean }
  | { k: "labels"; id: string; v: string[] }
  | { k: "folder"; id: string; v: string | null }
  | { k: "trash"; id: string; v: boolean }
  | { k: "remove"; id: string }
  | { k: "mkFolder"; id: string; name: string; parentId: string | null }
  | { k: "rmFolder"; id: string }
  | { k: "label"; label: string }
  | { k: "rmLabel"; label: string }
  | { k: "renameLabel"; from: string; to: string };

const base = (id: string, over: Partial<Note> = {}): Note => ({
  id, title: id, content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 1, updatedAt: 1, ...over,
} as Note);
const folder = (id: string, name: string, parentId: string | null): Folder => ({ id, name, color: "default", emoji: null, parentId, order: 0, createdAt: 1 } as Folder);

const own = (d: number) => [`n${d}a`, `n${d}b`];
const ALL = [0, 1, 2].flatMap(own);
const ownF = (d: number) => [`f${d}a`, `f${d}b`];
const ALLF = [0, 1, 2].flatMap(ownF);
const LABELS = ["dom", "praca", "dom/remont"];
let seq = 0;

const notes: ConvergenceDomain<Store, Op> = {
  name: "Notatki: notatki, foldery, etykiety",
  create: (doc) => {
    const store = createYjsStore(`conv-notes-${seq++}`);
    // Ten sam identyfikator klienta co replika pomocnika (powtarzalność) i wspólny stan początkowy (ponowne otwarcie).
    store.doc.clientID = doc.clientID;
    Y.applyUpdate(store.doc, Y.encodeStateAsUpdate(doc), BRIDGE);
    store.doc.on("update", (u: Uint8Array, origin: unknown) => { if (origin !== BRIDGE) Y.applyUpdate(doc, u); });
    doc.on("update", (u: Uint8Array, origin: unknown) => { if (typeof origin === "symbol" && origin.description === "convergence-remote") Y.applyUpdate(store.doc, u, BRIDGE); });
    return store;
  },
  ops: (device) => fc.oneof(
    { weight: 4, arbitrary: fc.record({ k: fc.constant("create" as const), id: fc.constantFrom(...own(device)), title: fc.constantFrom("Zakupy", "Budowa", "Piwo"), folderId: fc.constantFrom<string | null>(null, ...ownF(device)) }) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant("title" as const), id: fc.constantFrom(...ALL), v: fc.constantFrom("A", "B", "Zakupy 2") }) },
    { weight: 3, arbitrary: fc.record({ k: fc.constant("content" as const), id: fc.constantFrom(...ALL), v: fc.string({ maxLength: 20 }) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("pinned" as const), id: fc.constantFrom(...ALL), v: fc.boolean() }) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant("labels" as const), id: fc.constantFrom(...ALL), v: fc.subarray(LABELS) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("folder" as const), id: fc.constantFrom(...ALL), v: fc.constantFrom<string | null>(null, ...ALLF) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("trash" as const), id: fc.constantFrom(...ALL), v: fc.boolean() }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("remove" as const), id: fc.constantFrom(...ALL) }) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant("mkFolder" as const), id: fc.constantFrom(...ownF(device)), name: fc.constantFrom("Dom", "Praca"), parentId: fc.constantFrom<string | null>(null, ...ALLF) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("rmFolder" as const), id: fc.constantFrom(...ALLF) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("label" as const), label: fc.constantFrom(...LABELS) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("rmLabel" as const), label: fc.constantFrom(...LABELS) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("renameLabel" as const), from: fc.constantFrom(...LABELS), to: fc.constantFrom("dom2", "praca2") }) },
  ),
  apply: (s, op) => {
    const has = (id: string) => s.projectNotes().some((n) => n.id === id);
    switch (op.k) {
      case "create": if (!has(op.id)) s.upsertNote(base(op.id, { title: op.title, folderId: op.folderId })); break;
      case "title": s.patchNote(op.id, { title: op.v }); break;
      case "content": s.patchNote(op.id, { content: op.v }); break;
      case "pinned": s.patchNote(op.id, { pinned: op.v }); break;
      case "labels": s.patchNote(op.id, { labels: op.v }); break;
      case "folder": s.patchNote(op.id, { folderId: op.v }); break;
      case "trash": s.patchNote(op.id, { trashed: op.v, trashedAt: op.v ? 9000 : null }); break;
      case "remove": s.removeNote(op.id); break;
      case "mkFolder": if (!s.projectFolders().some((f) => f.id === op.id)) s.upsertFolder(folder(op.id, op.name, op.parentId === op.id ? null : op.parentId)); break;
      case "rmFolder": s.removeFolder(op.id); break;
      case "label": s.addLabel(op.label); break;
      case "rmLabel": s.removeLabelEverywhere(op.label); break;
      case "renameLabel": s.renameLabelEverywhere(op.from, op.to); break;
    }
  },
  project: (s) => ({
    notes: s.projectNotes().map((n) => ({ ...n, updatedAt: 0, text: s.getNoteText(n.id)?.toString() ?? null })).sort((a, b) => a.id.localeCompare(b.id)),
    folders: s.projectFolders().map((f) => ({ ...f, updatedAt: 0 })).sort((a, b) => a.id.localeCompare(b.id)),
    labels: s.projectLabels(),
  }),
  invariants: (p) => {
    const d = p as { notes: (Note & { text: string | null })[]; folders: Folder[]; labels: string[] };
    const out: string[] = [];
    if (new Set(d.notes.map((n) => n.id)).size !== d.notes.length) out.push("zdublowana notatka");
    if (new Set(d.folders.map((f) => f.id)).size !== d.folders.length) out.push("zdublowany folder");
    for (const n of d.notes) {
      if (n.text !== null && n.text !== n.content) out.push(`treść ${n.id}: projekcja ≠ tekst współdzielony`);
      for (const l of n.labels) if (!d.labels.includes(l)) out.push(`etykieta ${l} notatki ${n.id} poza projectLabels`);
    }
    return out;
  },
};

describe("zbieżność notatek (Z-17.9 §3.1)", () => {
  it("losowe przebiegi na 2–3 telefonach", () => {
    fc.assert(convergenceProperty(notes, { maxSteps: 16 }), { numRuns: convergenceRuns(30) });
  }, 120_000);

  it("obowiązkowy: zmiana tytułu na A i treści na B tej samej notatki — obie zostają, wynik równy", () => {
    const steps: Step<Op>[] = [
      { k: "op", d: 0, op: { k: "create", id: "n0a", title: "Zakupy", folderId: null } },
      { k: "deliver", from: 0, to: 1, n: 10 },
      { k: "op", d: 0, op: { k: "title", id: "n0a", v: "Zakupy 2" } },
      { k: "op", d: 1, op: { k: "content", id: "n0a", v: "mleko" } },
    ];
    expect(runScript(notes, steps)).toEqual({ ok: true });
  });
});

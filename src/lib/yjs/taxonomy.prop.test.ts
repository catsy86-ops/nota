import { describe, expect, it } from "vitest";
import fc from "fast-check";
import * as Y from "yjs";
import { convergenceProperty, convergenceRuns, runScript, type Applied, type ConvergenceDomain, type Step } from "@/test/convergence";
import { createYjsStore, type YjsStore } from "@/lib/yjsStore";
import { isUnderLabel } from "@/lib/labelTree";
import type { Folder, Note } from "@/lib/types/note";
import type { PropDef, PropType } from "@/lib/noteProps";

/**
 * 4.7 planu dopracowania: zbieżność folderów, etykiet i pól notatek na 2–3 telefonach. `convergence.notes.prop.test.ts` tworzy
 * i usuwa foldery oraz etykiety; tu dochodzi to, czego tam nie ma: **zmiana** folderu pole po polu (nazwa, kolor, emoji,
 * rodzic, szablon ze zdjęciem włącznie), zmiana nazwy etykiety na istniejącą albo zagnieżdżoną, typ pola oraz W5 — nic,
 * czego nikt nie usunął, nie ginie.
 */
const BRIDGE = Symbol("bridge");
type FolderPatch = Partial<Pick<Folder, "name" | "color" | "emoji" | "parentId" | "templateId">>;
type Op =
  | { k: "mkFolder"; id: string }
  | { k: "patchFolder"; id: string; v: FolderPatch }
  | { k: "rmFolder"; id: string }
  | { k: "labels"; id: string; v: string[] }
  | { k: "label"; label: string }
  | { k: "rmLabel"; label: string }
  | { k: "renameLabel"; from: string; to: string }
  | { k: "def"; id: string; name: string; type: PropType }
  | { k: "retype"; id: string; type: PropType }
  | { k: "rmDef"; id: string }
  | { k: "value"; id: string; def: string; v: string };

const ownF = (d: number) => [`f${d}a`, `f${d}b`];
const FOLDERS = [0, 1, 2].flatMap(ownF);
const NOTES = ["n0", "n1"];
const DEFS = ["p0", "p1"];
const LABELS = ["dom", "praca", "dom/remont", "praca/dom"];
const TYPES: PropType[] = ["text", "number", "select", "checkbox"];
const note = (id: string): Note => ({
  id, title: id, content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 1, updatedAt: 1,
} as Note);
let seq = 0;

interface Projection { folders: Folder[]; labels: string[]; defs: PropDef[]; notes: { id: string; labels: string[]; props: unknown }[] }

/** Dwie stałe notatki w stanie początkowym — jedna wspólna aktualizacja, żeby repliki nie tworzyły ich osobno. */
const START = (() => {
  const s = createYjsStore(`conv-taxonomy-start-${crypto.randomUUID()}`);
  s.doc.clientID = 999;
  for (const id of NOTES) s.upsertNote(note(id));
  return Y.encodeStateAsUpdate(s.doc);
})();

const domain: ConvergenceDomain<YjsStore, Op> = {
  name: "Foldery, etykiety, pola",
  create: (doc) => {
    const store = createYjsStore(`conv-taxonomy-${seq++}`);
    store.doc.clientID = doc.clientID;
    Y.applyUpdate(doc, START, Symbol("convergence-start"));
    Y.applyUpdate(store.doc, Y.encodeStateAsUpdate(doc), BRIDGE);
    store.doc.on("update", (u: Uint8Array, origin: unknown) => { if (origin !== BRIDGE) Y.applyUpdate(doc, u); });
    doc.on("update", (u: Uint8Array, origin: unknown) => { if (typeof origin === "symbol" && origin.description === "convergence-remote") Y.applyUpdate(store.doc, u, BRIDGE); });
    return store;
  },
  ops: (device) => fc.oneof(
    { weight: 4, arbitrary: fc.record({ k: fc.constant("mkFolder" as const), id: fc.constantFrom(...ownF(device)) }) },
    { weight: 6, arbitrary: fc.record({ k: fc.constant("patchFolder" as const), id: fc.constantFrom(...FOLDERS), v: fc.record({
      name: fc.constantFrom("Dom", "Praca", "Wakacje"), color: fc.constantFrom("mint" as const, "coral" as const), emoji: fc.constantFrom(null, "🏠"),
      parentId: fc.constantFrom(null, ...FOLDERS), templateId: fc.constantFrom(undefined, "t1", "t2"),
    }, { requiredKeys: [] }) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("rmFolder" as const), id: fc.constantFrom(...FOLDERS) }) },
    { weight: 3, arbitrary: fc.record({ k: fc.constant("labels" as const), id: fc.constantFrom(...NOTES), v: fc.subarray(LABELS) }) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant("label" as const), label: fc.constantFrom(...LABELS) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("rmLabel" as const), label: fc.constantFrom(...LABELS) }) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant("renameLabel" as const), from: fc.constantFrom(...LABELS), to: fc.constantFrom(...LABELS, "dom/nowa") }) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant("def" as const), id: fc.constantFrom(...DEFS), name: fc.constantFrom("Ilość", "Etap"), type: fc.constantFrom(...TYPES) }) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant("retype" as const), id: fc.constantFrom(...DEFS), type: fc.constantFrom(...TYPES) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("rmDef" as const), id: fc.constantFrom(...DEFS) }) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant("value" as const), id: fc.constantFrom(...NOTES), def: fc.constantFrom(...DEFS), v: fc.constantFrom("5", "tak", "montaż") }) },
  ),
  apply: (s, op) => {
    switch (op.k) {
      case "mkFolder": if (!s.projectFolders().some((f) => f.id === op.id)) s.upsertFolder({ id: op.id, name: op.id, color: "default", emoji: null, parentId: null, order: 0, createdAt: 1 } as Folder); break;
      case "patchFolder": s.patchFolder(op.id, op.v); break;
      case "rmFolder": s.removeFolder(op.id); break;
      case "labels": s.patchNote(op.id, { labels: op.v }); break;
      case "label": s.addLabel(op.label); break;
      case "rmLabel": s.removeLabelEverywhere(op.label); break;
      case "renameLabel": s.renameLabelEverywhere(op.from, op.to); break;
      case "def": s.upsertPropDef({ id: op.id, name: op.name, type: op.type, order: 0, ...(op.type === "select" ? { options: ["montaż"] } : {}) }); break;
      case "retype": s.changePropType(op.id, op.type); break;
      case "rmDef": s.deletePropDef(op.id); break;
      case "value": { const cur = s.projectNotes().find((n) => n.id === op.id)?.props ?? {}; s.patchNote(op.id, { props: { ...cur, [op.def]: op.v } }); break; }
    }
  },
  project: (s): Projection => ({
    folders: s.projectFolders().map((f) => ({ ...f, updatedAt: 0 })).sort((a, b) => a.id.localeCompare(b.id)),
    labels: s.projectLabels(),
    defs: s.projectPropDefs(),
    notes: s.projectNotes().map((n) => ({ id: n.id, labels: n.labels, props: n.props ?? {} })).sort((a, b) => a.id.localeCompare(b.id)),
  }),
  invariants: (p) => {
    const d = p as Projection;
    const out: string[] = [];
    for (const n of d.notes) {
      if (new Set(n.labels).size !== n.labels.length) out.push(`${n.id}: zdublowana etykieta`);
      for (const l of n.labels) if (!d.labels.includes(l)) out.push(`etykieta ${l} notatki ${n.id} poza listą`);
    }
    if (new Set(d.defs.map((x) => x.id)).size !== d.defs.length) out.push("zdublowane pole");
    return out;
  },
  losses: (history, p) => lost(history, p as Projection),
};

function lost(history: readonly Applied<Op>[], p: Projection): string[] {
  const out: string[] = [];
  const ops = history.map((h) => h.op);
  for (const id of FOLDERS) {
    if (ops.some((o) => o.k === "rmFolder" && o.id === id)) continue;
    const made = history.findIndex((h) => h.op.k === "mkFolder" && h.op.id === id);
    if (made < 0) continue;
    const f = p.folders.find((x) => x.id === id);
    if (!f) { out.push(`folder ${id} zniknął, choć nikt go nie usunął`); continue; }
    // Pole zmieniane tylko na telefonie właściciela: zostaje jego ostatnia wartość, cokolwiek inni robią z innymi polami.
    for (const field of ["name", "color", "emoji", "parentId", "templateId"] as const) {
      const writes = history.flatMap((h, i) => (h.op.k === "patchFolder" && h.op.id === id && field in h.op.v ? [{ i, device: h.device, value: h.op.v[field] }] : []));
      if (!writes.length || writes.some((w) => w.device !== history[made].device || w.i < made)) continue;
      const want = writes[writes.length - 1].value;
      if ((f[field] ?? null) !== (want ?? null)) out.push(`folder ${id}.${field}: ${String(f[field])} zamiast ${String(want)}`);
    }
  }
  for (const l of LABELS) {
    const touched = ops.some((o) => (o.k === "rmLabel" && o.label === l) || (o.k === "renameLabel" && isUnderLabel(l, o.from)));
    if (!touched && ops.some((o) => o.k === "label" && o.label === l) && !p.labels.includes(l)) out.push(`etykieta ${l} zniknęła, choć nikt jej nie usunął`);
  }
  return out;
}

describe("zbieżność folderów, etykiet i pól (4.7)", () => {
  it("losowe przebiegi na 2–3 telefonach", () => {
    fc.assert(convergenceProperty(domain, { maxSteps: 14 }), { numRuns: convergenceRuns(40), ...(process.env.CONVERGENCE_RUNS ? {} : { seed: 47 }) });
  }, 120_000);

  const op = (d: number, o: Op): Step<Op> => ({ k: "op", d, op: o });
  it("obowiązkowy: jeden telefon zmienia nazwę folderu, drugi kolor — zostają obie zmiany", () => {
    const steps = [op(0, { k: "mkFolder", id: "f0a" }), { k: "sync", from: 0, to: 1 } as Step<Op>,
      op(0, { k: "patchFolder", id: "f0a", v: { name: "Praca" } }), op(1, { k: "patchFolder", id: "f0a", v: { color: "mint" } })];
    let seen: Projection | null = null;
    const spy = { ...domain, losses: (_h: readonly Applied<Op>[], p: unknown) => { seen = p as Projection; return []; } };
    expect(runScript(spy, steps)).toEqual({ ok: true });
    expect(seen!.folders).toEqual([expect.objectContaining({ id: "f0a", name: "Praca", color: "mint" })]);
  });

  it("obowiązkowy: zmiana nazwy gałęzi równolegle z nową etykietą w tej gałęzi — nowa etykieta nie ginie", () => {
    const steps = [op(0, { k: "label", label: "dom" }), { k: "sync", from: 0, to: 1 } as Step<Op>,
      op(0, { k: "renameLabel", from: "dom", to: "praca" }), op(1, { k: "labels", id: "n0", v: ["dom/remont"] })];
    let seen: Projection | null = null;
    const spy = { ...domain, losses: (_h: readonly Applied<Op>[], p: unknown) => { seen = p as Projection; return []; } };
    expect(runScript(spy, steps)).toEqual({ ok: true });
    expect(seen!.labels).toEqual(["dom/remont", "praca"]);
  });
});

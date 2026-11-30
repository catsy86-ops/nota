import { describe, expect, it } from "vitest";
import fc from "fast-check";
import * as Y from "yjs";
import { convergenceProperty, convergenceRuns, runScript, type ConvergenceDomain, type Step } from "@/test/convergence";
import { createYjsStore, type YjsStore } from "./yjsStore";
import type { Note } from "@/lib/types/note";

/**
 * Z-17.9 §3.1, część 2 (2026-11-30): to, czego nie obejmuje `convergence.notes.prop.test.ts` — sesja edycji treści
 * otwarta przez kilka kroków (zmiany peera w trakcie, `rebaseTextEdit`), przypomnienia, właściwości (definicje
 * i wartości), skarbiec (blokada, nowy szyfrogram, zdjęcie blokady) i scalenie stanu z pliku (`mergeSyncState`,
 * jak synchronizacja przez plik). Mostek magazyn ↔ replika jak w części 1.
 */

const BRIDGE = Symbol("bridge");
type Store = YjsStore;
type Op =
  | { k: "create"; id: string }
  | { k: "open"; id: string }
  | { k: "type"; id: string; at: number; ins: string; del: number }
  | { k: "rebase"; id: string }
  | { k: "close"; id: string }
  | { k: "content"; id: string; v: string }
  | { k: "reminder"; id: string; at: number | null; repeat: "none" | "daily" | "weekly" }
  | { k: "propDef"; id: string; name: string }
  | { k: "rmPropDef"; id: string }
  | { k: "prop"; id: string; def: string; v: string }
  | { k: "lock"; id: string; token: string }
  | { k: "setVault"; id: string; token: string }
  | { k: "unlock"; id: string; content: string }
  | { k: "fileMerge"; from: number };

const base = (id: string): Note => ({
  id, title: id, content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 1, updatedAt: 1,
} as Note);

const own = (d: number) => [`n${d}a`, `n${d}b`];
const ALL = [0, 1, 2].flatMap(own);
const DEFS = ["p1", "p2"];

/** Szkic otwartego edytora na replice: treść bazy plus to, co użytkownik dopisał od otwarcia. */
const drafts = new WeakMap<Store, Map<string, string>>();
/** Magazyny bieżącego przebiegu po urządzeniu — źródło „pliku” dla `fileMerge`. */
const live = new Map<number, Store>();

const domain: ConvergenceDomain<Store, Op> = {
  name: "Notatki: sesje edycji, przypomnienia, właściwości, skarbiec, plik",
  create: (doc) => {
    // Pierwsza replika przebiegu ma clientID 1 — nowy przebieg, stare magazyny nie mogą wejść jako „plik”.
    if (doc.clientID === 1) live.clear();
    const store = createYjsStore(`conv-notes2-${doc.clientID}-${Math.random()}`);
    store.doc.clientID = doc.clientID;
    Y.applyUpdate(store.doc, Y.encodeStateAsUpdate(doc), BRIDGE);
    store.doc.on("update", (u: Uint8Array, origin: unknown) => { if (origin !== BRIDGE) Y.applyUpdate(doc, u); });
    doc.on("update", (u: Uint8Array, origin: unknown) => { if (typeof origin === "symbol" && origin.description === "convergence-remote") Y.applyUpdate(store.doc, u, BRIDGE); });
    drafts.set(store, new Map());
    return store;
  },
  ops: (device) => fc.oneof(
    { weight: 3, arbitrary: fc.record({ k: fc.constant("create" as const), id: fc.constantFrom(...own(device)) }) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant("open" as const), id: fc.constantFrom(...ALL) }) },
    { weight: 4, arbitrary: fc.record({ k: fc.constant("type" as const), id: fc.constantFrom(...ALL), at: fc.nat(30), ins: fc.constantFrom("a", "bc", "Ż", "\n"), del: fc.nat(3) }) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant("rebase" as const), id: fc.constantFrom(...ALL) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("close" as const), id: fc.constantFrom(...ALL) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("content" as const), id: fc.constantFrom(...ALL), v: fc.constantFrom("mleko", "", "chleb\nmasło") }) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant("reminder" as const), id: fc.constantFrom(...ALL), at: fc.constantFrom<number | null>(null, 1_800_000_000_000, 1_800_000_360_000), repeat: fc.constantFrom("none" as const, "daily" as const, "weekly" as const) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("propDef" as const), id: fc.constantFrom(...DEFS), name: fc.constantFrom("Status", "Klient") }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("rmPropDef" as const), id: fc.constantFrom(...DEFS) }) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant("prop" as const), id: fc.constantFrom(...ALL), def: fc.constantFrom(...DEFS), v: fc.constantFrom("nowe", "gotowe") }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("lock" as const), id: fc.constantFrom(...ALL), token: fc.constantFrom("T1", "T2") }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("setVault" as const), id: fc.constantFrom(...ALL), token: fc.constantFrom("T3", "T4") }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("unlock" as const), id: fc.constantFrom(...ALL), content: fc.constantFrom("odszyfrowane", "") }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("fileMerge" as const), from: fc.constantFrom(0, 1, 2) }) },
  ),
  apply: (s, op, device) => {
    live.set(device, s);
    const open = drafts.get(s)!;
    const has = (id: string) => s.projectNotes().some((n) => n.id === id);
    switch (op.k) {
      case "create": if (!has(op.id)) s.upsertNote(base(op.id)); break;
      case "open": { const t = s.beginTextEdit(op.id); if (t !== null) open.set(op.id, t); break; }
      case "type": {
        const d = open.get(op.id);
        if (d === undefined || !s.isTextEditOpen(op.id)) break;
        const at = Math.min(op.at, d.length);
        const next = d.slice(0, at) + op.ins + d.slice(Math.min(d.length, at + op.del));
        open.set(op.id, next);
        // Zapis szkicu jak edytor po przerwie w pisaniu: względem bazy sesji, nie całego dokumentu.
        s.patchNote(op.id, { content: next });
        break;
      }
      case "rebase": {
        const d = open.get(op.id);
        if (d === undefined) break;
        const r = s.rebaseTextEdit(op.id, d, [0, 0]);
        if (r) open.set(op.id, r.text);
        break;
      }
      case "close": s.endTextEdit(op.id); open.delete(op.id); break;
      case "content": s.patchNote(op.id, { content: op.v }); break;
      case "reminder": s.patchNote(op.id, { reminder: op.at, reminderRepeat: op.at === null ? "none" : op.repeat }); break;
      case "propDef": s.upsertPropDef({ id: op.id, name: op.name, type: "text", order: op.id === "p1" ? 0 : 1 }); break;
      case "rmPropDef": s.deletePropDef(op.id); break;
      case "prop": {
        const n = s.projectNotes().find((x) => x.id === op.id);
        if (n && !s.isLocked(op.id)) s.patchNote(op.id, { props: { ...(n.props ?? {}), [op.def]: op.v } });
        break;
      }
      case "lock": if (s.lockNote(op.id, op.token)) open.delete(op.id); break;
      case "setVault": s.setVault(op.id, op.token); break;
      case "unlock": s.unlockNote(op.id, { title: op.id, content: op.content, checklist: [], labels: [] }); break;
      case "fileMerge": {
        const src = live.get(op.from);
        if (src && src !== s) s.mergeSyncState(src.encodeSyncState());
        break;
      }
    }
  },
  project: (s) => ({
    notes: s.projectNotes()
      .map((n) => ({ ...n, updatedAt: 0, text: s.getNoteText(n.id)?.toString() ?? null, locked: s.isLocked(n.id), vault: s.getVault(n.id) ?? null }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    defs: s.projectPropDefs(),
  }),
  invariants: (p) => {
    const d = p as { notes: (Note & { text: string | null; locked: boolean; vault: string | null })[]; defs: { id: string }[] };
    const out: string[] = [];
    if (new Set(d.notes.map((n) => n.id)).size !== d.notes.length) out.push("zdublowana notatka");
    for (const n of d.notes) {
      if (!n.locked && n.text !== null && n.text !== n.content) out.push(`treść ${n.id}: projekcja ≠ tekst współdzielony`);
      // Notatka prywatna nie pokazuje jawnej treści ani tekstu do edycji.
      if (n.locked && (n.content || n.text !== null)) out.push(`prywatna ${n.id}: jawna treść w dokumencie`);
      if (n.locked && !n.vault) out.push(`prywatna ${n.id}: bez szyfrogramu`);
    }
    return out;
  },
};

describe("zbieżność notatek, część 2 (Z-17.9 §3.1, 2026-11-30)", () => {
  it("losowe przebiegi na 2–3 telefonach", () => {
    fc.assert(convergenceProperty(domain, { maxSteps: 18 }), { numRuns: convergenceRuns(30) });
  }, 180_000);

  it("obowiązkowy: edytor otwarty na A, peer B dopisuje — zapis A nie kasuje tekstu B, wynik równy", () => {
    const steps: Step<Op>[] = [
      { k: "op", d: 0, op: { k: "create", id: "n0a" } },
      { k: "op", d: 0, op: { k: "content", id: "n0a", v: "mleko" } },
      { k: "deliver", from: 0, to: 1, n: 10 },
      { k: "op", d: 0, op: { k: "open", id: "n0a" } },
      { k: "op", d: 1, op: { k: "type", id: "n0a", at: 99, ins: "bc", del: 0 } },
      { k: "op", d: 1, op: { k: "open", id: "n0a" } },
      { k: "op", d: 1, op: { k: "type", id: "n0a", at: 0, ins: "Ż", del: 0 } },
      { k: "deliver", from: 1, to: 0, n: 10 },
      { k: "op", d: 0, op: { k: "type", id: "n0a", at: 5, ins: "a", del: 0 } },
    ];
    expect(runScript(domain, steps)).toEqual({ ok: true });
  });

  it("obowiązkowy: A blokuje notatkę, B równolegle zmienia treść — wynik równy i bez jawnej treści przy blokadzie", () => {
    const steps: Step<Op>[] = [
      { k: "op", d: 0, op: { k: "create", id: "n0a" } },
      { k: "deliver", from: 0, to: 1, n: 10 },
      { k: "op", d: 0, op: { k: "lock", id: "n0a", token: "T1" } },
      { k: "op", d: 1, op: { k: "content", id: "n0a", v: "chleb\nmasło" } },
    ];
    expect(runScript(domain, steps)).toEqual({ ok: true });
  });

  it("obowiązkowy: scalenie z pliku drugiego telefonu i potem zwykła wymiana — bez duplikatów, wynik równy", () => {
    const steps: Step<Op>[] = [
      { k: "op", d: 0, op: { k: "create", id: "n0a" } },
      { k: "op", d: 0, op: { k: "reminder", id: "n0a", at: 1_800_000_000_000, repeat: "daily" } },
      { k: "op", d: 1, op: { k: "create", id: "n1a" } },
      { k: "op", d: 1, op: { k: "fileMerge", from: 0 } },
      { k: "op", d: 1, op: { k: "reminder", id: "n0a", at: null, repeat: "none" } },
    ];
    expect(runScript(domain, steps)).toEqual({ ok: true });
  });
});

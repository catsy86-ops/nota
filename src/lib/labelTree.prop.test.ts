import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  LABEL_MAX_DEPTH, LABEL_SEP, buildLabelRows, cleanLabelPath, isUnderLabel, labelDepth, noteMatchesLabel, parentLabel,
  planLabelRename, renameLabelBranch, visibleLabelRows,
} from "./labelTree";

/** 4.7 planu dopracowania: własności drzewa etykiet (przykłady są w `labelTree.test.ts`). Ścieżki z małego alfabetu, żeby gałęzie się nakładały. */
const segment = fc.constantFrom("a", "b", "ab", "ż", "Dom");
const path = (max = 3) => fc.array(segment, { minLength: 1, maxLength: max }).map((s) => s.join(LABEL_SEP));
const labels = fc.uniqueArray(path(), { maxLength: 8 });

describe("własności etykiet zagnieżdżonych (4.7)", () => {
  it("cleanLabelPath: dowolny tekst → bez pustych segmentów, w limicie głębokości, drugie czyszczenie nic nie zmienia", () => {
    const messy = fc.array(fc.oneof(segment, fc.constantFrom("", " ", "/", "//", " a ", "\t"), fc.string({ maxLength: 5 })), { maxLength: 12 }).map((p) => p.join("/"));
    fc.assert(fc.property(messy, (raw) => {
      const out = cleanLabelPath(raw);
      expect(cleanLabelPath(out)).toBe(out);
      expect(labelDepth(out)).toBeLessThanOrEqual(LABEL_MAX_DEPTH);
      if (out) for (const s of out.split(LABEL_SEP)) expect(s).toBe(s.trim() || "pusty segment");
    }), { numRuns: 300, seed: 47 });
  });

  it("zmiana nazwy gałęzi: spoza gałęzi nic nie rusza, z gałęzi nic nie ginie, bez duplikatów", () => {
    fc.assert(fc.property(labels, path(), path(2), (all, from, to) => {
      const out = renameLabelBranch(all, from, to);
      expect(new Set(out).size).toBe(out.length);
      const expected = new Set(all.map((l) => (isUnderLabel(l, from) ? to + l.slice(from.length) : l)));
      expect(new Set(out)).toEqual(expected);
    }), { numRuns: 300, seed: 47 });
  });

  it("zmiana nazwy na nową i z powrotem oddaje te same etykiety", () => {
    fc.assert(fc.property(labels, path(), (all, from) => {
      expect(renameLabelBranch(renameLabelBranch(all, from, "nowa"), "nowa", from)).toEqual(all);
    }), { numRuns: 200, seed: 47 });
  });

  it("plan zmiany nazwy: „scalenie” wtedy, gdy cel już istnieje poza gałęzią; „Cofnij” ma dokładnie zmienione notatki", () => {
    const notes = fc.array(labels, { maxLength: 5 }).map((ls) => ls.map((l, i) => ({ id: `n${i}`, labels: l })));
    fc.assert(fc.property(notes, path(), path(2), (ns, from, to) => {
      const all = [...new Set(ns.flatMap((n) => n.labels))];
      const plan = planLabelRename(ns, all, from, to);
      if (to === from) { expect(plan).toEqual({ target: null, merge: false, affected: [] }); return; }
      expect(plan.target).toBe(to);
      expect(plan.affected.map((a) => a.id)).toEqual(ns.filter((n) => noteMatchesLabel(n.labels, from)).map((n) => n.id));
      for (const a of plan.affected) expect(a.labels).toEqual(ns.find((n) => n.id === a.id)!.labels);
      const outside = all.filter((l) => !isUnderLabel(l, from));
      if (!isUnderLabel(to, from)) expect(plan.merge).toBe(outside.some((l) => isUnderLabel(l, to)) || all.some((l) => isUnderLabel(l, from) && isUnderLabel(l, to)));
    }), { numRuns: 300, seed: 47 });
  });

  it("wiersze drzewa: każda etykieta i każdy jej rodzic raz, rodzic zawsze przed dziećmi, gałąź w jednym kawałku", () => {
    fc.assert(fc.property(labels, (all) => {
      const rows = buildLabelRows(all).map((r) => r.label);
      expect(new Set(rows).size).toBe(rows.length);
      for (const l of all) expect(rows).toContain(l);
      rows.forEach((l, i) => {
        const p = parentLabel(l);
        if (p !== null) expect(rows.slice(0, i)).toContain(p);
        const branch = rows.flatMap((r, j) => (isUnderLabel(r, l) ? [j] : []));
        expect(branch).toEqual(branch.map((_, k) => i + k));
      });
    }), { numRuns: 200, seed: 47 });
  });

  it("zwijanie: aktywna etykieta nigdy nie znika, a wiersz widać wtedy, gdy widać jego rodzica i rodzic jest otwarty", () => {
    fc.assert(fc.property(labels.filter((l) => l.length > 0), fc.uniqueArray(path()), fc.nat(), (all, closed, pick) => {
      const rows = buildLabelRows(all);
      const active = all[pick % all.length];
      const shown = visibleLabelRows(rows, (l) => closed.includes(l), active);
      const open = new Map(shown.map((s) => [s.row.label, s.open]));
      expect(open.has(active)).toBe(true);
      for (const r of rows) {
        const p = parentLabel(r.label);
        expect(open.has(r.label)).toBe(p === null || open.get(p) === true);
      }
    }), { numRuns: 200, seed: 47 });
  });
});

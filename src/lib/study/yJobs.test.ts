import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { cleanJobMeta, type JobMeta } from "./jobs";
import { createYJobs } from "./yJobs";

const SEP = "\u0001";
const J = `j${SEP}s1`;

/** Dwa telefony bez zasięgu; `sync` wymienia zmiany w obie strony. */
function phones() {
  const docs = [new Y.Doc(), new Y.Doc()] as const;
  const [a, b] = docs.map(createYJobs);
  const sync = () => {
    const [ua, ub] = docs.map((d) => Y.encodeStateAsUpdate(d));
    Y.applyUpdate(docs[1], ua);
    Y.applyUpdate(docs[0], ub);
  };
  const both = () => { sync(); expect(b.get("s1")).toEqual(a.get("s1")); return a.get("s1")!; };
  a.setMeta("s1", { status: "quote", scope: "Bateria" }, 10);
  sync();
  return { docs, a, b, sync, both };
}

/** Zapis starszej wersji: cały wpis z jej stanu, z zachowanym nieznanym odciskiem, bez kluczy `f`. */
function oldWrite(doc: Y.Doc, patch: Partial<JobMeta>) {
  const map = doc.getMap<Record<string, unknown>>("studyJobs");
  map.set(J, { ...map.get(J), ...patch });
}

describe("zlecenie na dwóch telefonach bez zasięgu (P6)", () => {
  // Kto wygra wpis `j`, zależy od losowych numerów dokumentów, stąd powtórki.
  it("status, wpłata, zakres i termin zmienione osobno zostają wszystkie", () => {
    for (let i = 0; i < 12; i++) {
      const { a, b, both } = phones();
      a.setMeta("s1", { status: "done" }, 100);
      b.setMeta("s1", { scope: "Bateria i syfon" }, 101);
      expect(both()).toMatchObject({ status: "done", doneAt: 100, scope: "Bateria i syfon", changedAt: 101 });
      a.setMeta("s1", { status: "paid" }, 200);
      b.setMeta("s1", { paidAmount: 350 }, 201);
      expect(both()).toMatchObject({ status: "paid", statusAt: 200, doneAt: 100, paidAmount: 350 });
      a.setMeta("s1", { term: "2026-11-05T14:00" }, 300);
      b.setMeta("s1", { paidAmount: undefined }, 301);
      expect(both()).toMatchObject({ term: "2026-11-05T14:00", status: "paid" });
      expect(both().paidAmount).toBeUndefined();
    }
  });

  it("„Cofnij” statusu nie wraca z wpisu drugiego telefonu", () => {
    for (let i = 0; i < 12; i++) {
      const { a, b, sync, both } = phones();
      const { status, statusAt, doneAt } = a.get("s1")!;
      a.setMeta("s1", { status: "paid" }, 100);
      sync();
      a.setMeta("s1", { status, statusAt, doneAt }, 110);
      b.setMeta("s1", { term: "2026-11-05T14:00" }, 111);
      expect(both()).toMatchObject({ status: "quote", statusAt: 10, term: "2026-11-05T14:00" });
      expect(both().doneAt).toBeUndefined();
    }
  });

  it("zmiana ze starszej wersji nie jest pomijana, a następna u nas jej nie cofa", () => {
    const { docs: [, doc], a, b, both } = phones();
    a.setMeta("s1", { status: "done", paidAmount: 100 }, 100);
    both();
    oldWrite(doc, { status: "paid", statusAt: 200, paidAmount: 150 });
    expect(both()).toMatchObject({ status: "paid", statusAt: 200, paidAmount: 150 });
    b.setMeta("s1", { term: "2026-11-05T14:00" }, 300);
    expect(both()).toMatchObject({ status: "paid", statusAt: 200, paidAmount: 150, term: "2026-11-05T14:00" });
  });

  it("wpis `j` ma wszystkie pola dla starszej wersji, a kopia nie niesie odcisku", () => {
    const { docs: [doc], a } = phones();
    a.setMeta("s1", { status: "paid", paidAmount: 50 }, 100);
    expect(cleanJobMeta(doc.getMap("studyJobs").get(J))).toMatchObject({ status: "paid", paidAmount: 50, scope: "Bateria" });
    expect(JSON.stringify(a.dump())).not.toContain("sig");
  });

  it("zdjęcie zlecenia usuwa klucze pól, a przywrócenie oddaje je bez zmian", () => {
    const { docs: [doc], a } = phones();
    a.setMeta("s1", { status: "paid", paidAmount: 50 }, 100);
    const before = a.get("s1")!;
    const gone = a.remove("s1")!;
    expect([...doc.getMap("studyJobs").keys()]).toEqual([]);
    a.restore("s1", gone);
    expect(a.get("s1")).toEqual(before);
  });

  it("zniszczony klucz statusu nie chowa zlecenia", () => {
    const { docs: [doc], a } = phones();
    doc.getMap("studyJobs").set(`f${SEP}s1${SEP}state`, ["nieznany", "x", null]);
    expect(a.get("s1")).toMatchObject({ status: "quote", scope: "Bateria" });
  });
});

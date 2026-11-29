import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { convergenceProperty, convergenceRuns, runScript, type ConvergenceDomain, type Step } from "@/test/convergence";
import { createYJobs } from "./yJobs";
import { JOB_STATUSES, type Job, type JobStatus, type QuoteItem } from "./jobs";

/**
 * Z-17.9 §3.4, grupa 3: zbieżność zleceń własnych i wycen (pieniądze: marża, rabat, pozycje, status zapłaty). Projekcja = `dump()`
 * oraz odczyt `all()` (pozycje w kolejności interfejsu). Czas podaje operacja, żeby przebieg był powtarzalny.
 */

type Store = { y: ReturnType<typeof createYJobs>; removed: { site: string; job: Job }[] };
type Op =
  | { k: "meta"; site: string; status: JobStatus; scope: string; margin: number; now: number }
  | { k: "item"; site: string; id: string; kind: QuoteItem["kind"]; price: number; order: number; now: number }
  | { k: "rmItem"; site: string; id: string }
  | { k: "doc"; site: string; discount: number | undefined; notes: string; now: number }
  | { k: "remove"; site: string }
  | { k: "restore" };

const SITES = ["s1", "s2"];
const own = (d: number) => [`i${d}a`, `i${d}b`, `i${d}c`];
const ALL = [0, 1, 2].flatMap(own);
const TIMES = [1000, 2000, 3000];

const jobs: ConvergenceDomain<Store, Op> = {
  name: "Praca: zlecenia i wyceny",
  create: (doc) => ({ y: createYJobs(doc), removed: [] }),
  ops: (device) => fc.oneof(
    { weight: 3, arbitrary: fc.record({ k: fc.constant("meta" as const), site: fc.constantFrom(...SITES), status: fc.constantFrom(...JOB_STATUSES), scope: fc.constantFrom("", "kran", "bateria"), margin: fc.constantFrom(0, 10, 20), now: fc.constantFrom(...TIMES) }) },
    { weight: 4, arbitrary: fc.record({ k: fc.constant("item" as const), site: fc.constantFrom(...SITES), id: fc.constantFrom(...own(device)), kind: fc.constantFrom<QuoteItem["kind"]>("labor", "material"), price: fc.constantFrom(10, 100, 250.5), order: fc.constantFrom(1, 2, 2), now: fc.constantFrom(...TIMES) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("rmItem" as const), site: fc.constantFrom(...SITES), id: fc.constantFrom(...ALL) }) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant("doc" as const), site: fc.constantFrom(...SITES), discount: fc.constantFrom<number | undefined>(undefined, 5, 10), notes: fc.constantFrom("", "zaliczka 30%"), now: fc.constantFrom(...TIMES) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("remove" as const), site: fc.constantFrom(...SITES) }) },
    { weight: 1, arbitrary: fc.constant({ k: "restore" } as Op) },
  ),
  apply: (s, op) => {
    const y = s.y;
    switch (op.k) {
      case "meta": y.setMeta(op.site, { status: op.status, scope: op.scope || undefined, margin: op.margin || undefined }, op.now); break;
      case "item": y.saveItem(op.site, { id: op.id, kind: op.kind, name: "rura", qty: 1, unit: "szt.", price: op.price, order: op.order }); break;
      case "rmItem": y.removeItem(op.site, op.id); break;
      case "doc": y.setDoc(op.site, { discount: op.discount, notes: op.notes || undefined }, op.now); break;
      case "remove": { const job = y.remove(op.site); if (job) s.removed.push({ site: op.site, job }); break; }
      case "restore": { const r = s.removed.pop(); if (r) y.restore(r.site, r.job); break; }
    }
  },
  project: (s) => ({ dump: s.y.dump(), jobs: Object.fromEntries([...s.y.all()].map(([site, j]) => [site, j.items.map((i) => i.id)])) }),
  invariants: (p) => Object.entries((p as { jobs: Record<string, string[]> }).jobs).flatMap(([site, ids]) => (new Set(ids).size === ids.length ? [] : [`zdublowana pozycja wyceny na ${site}`])),
};

describe("zbieżność Pracy: zlecenia i wyceny (Z-17.9)", () => {
  it("losowe przebiegi na 2–3 telefonach", () => {
    fc.assert(convergenceProperty(jobs), { numRuns: convergenceRuns() });
  });

  it("obowiązkowy: status zmieniony na A równolegle z dopisaniem pozycji na B — oba zostają, wynik równy", () => {
    const steps: Step<Op>[] = [
      { k: "op", d: 0, op: { k: "meta", site: "s1", status: "quote", scope: "kran", margin: 10, now: 1000 } },
      { k: "deliver", from: 0, to: 1, n: 10 },
      { k: "op", d: 0, op: { k: "meta", site: "s1", status: "paid", scope: "kran", margin: 10, now: 2000 } },
      { k: "op", d: 1, op: { k: "item", site: "s1", id: "i1a", kind: "labor", price: 100, order: 1, now: 2000 } },
    ];
    expect(runScript(jobs, steps)).toEqual({ ok: true });
  });
});

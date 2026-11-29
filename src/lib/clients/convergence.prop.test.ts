import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { convergenceProperty, convergenceRuns, runScript, type ConvergenceDomain, type Step } from "@/test/convergence";
import { createYClients } from "./yClients";
import type { Client } from "./model";

/**
 * Z-17.9 §3.4, grupa 3: zbieżność kartoteki klientów (pola pod osobnymi kluczami, powiązania z budowami, usunięcie i „Cofnij”).
 * Projekcja = `dump()` (lista w kolejności interfejsu: aktywni po nazwie, potem archiwalni; powiązania tylko z istniejącymi klientami).
 */

type Store = { y: ReturnType<typeof createYClients>; removed: { client: Client; siteIds: string[] }[] };
type Op =
  | { k: "add"; id: string; name: string; created: number }
  | { k: "field"; id: string; field: "name" | "phone" | "note" | "archived"; value: string | number }
  | { k: "remove"; id: string }
  | { k: "restore" }
  | { k: "link"; site: string; id: string }
  | { k: "unlink"; site: string };

const own = (d: number) => [`c${d}a`, `c${d}b`];
const ALL = [0, 1, 2].flatMap(own);
const SITES = ["s1", "s2", "s3"];
const blank = (id: string, name: string, created: number): Client => ({ id, name, kind: "person", nip: "", address1: "", address2: "", phone: "", email: "", note: "", created });

const clients: ConvergenceDomain<Store, Op> = {
  name: "Praca: klienci",
  create: (doc) => ({ y: createYClients(doc), removed: [] }),
  ops: (device) => fc.oneof(
    { weight: 3, arbitrary: fc.record({ k: fc.constant("add" as const), id: fc.constantFrom(...own(device)), name: fc.constantFrom("Kowalski", "Nowak", "Żak"), created: fc.constantFrom(1000, 2000) }) },
    { weight: 3, arbitrary: fc.oneof(
      fc.record({ k: fc.constant("field" as const), id: fc.constantFrom(...ALL), field: fc.constantFrom("name" as const, "phone" as const, "note" as const), value: fc.constantFrom("Kowalski", "Nowak", "600 100 200", "stały klient") }),
      fc.record({ k: fc.constant("field" as const), id: fc.constantFrom(...ALL), field: fc.constant("archived" as const), value: fc.constantFrom(5000, 6000) }),
    ) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("remove" as const), id: fc.constantFrom(...ALL) }) },
    { weight: 1, arbitrary: fc.constant({ k: "restore" } as Op) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant("link" as const), site: fc.constantFrom(...SITES), id: fc.constantFrom(...ALL) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("unlink" as const), site: fc.constantFrom(...SITES) }) },
  ),
  apply: (s, op) => {
    const y = s.y;
    switch (op.k) {
      case "add": y.add(blank(op.id, op.name, op.created)); break;
      case "field": y.setField(op.id, op.field, op.value); break;
      case "remove": { const r = y.remove(op.id); if (r) s.removed.push(r); break; }
      case "restore": { const r = s.removed.pop(); if (r) y.restore(r.client, r.siteIds); break; }
      case "link": y.linkSite(op.site, op.id); break;
      case "unlink": y.unlinkSite(op.site); break;
    }
  },
  project: (s) => s.y.dump(),
  invariants: (p) => {
    const { clients: list, sites } = p as { clients: Client[]; sites: Record<string, string> };
    const ids = new Set(list.map((c) => c.id));
    return [
      ...(ids.size === list.length ? [] : ["zdublowany klient"]),
      ...Object.entries(sites).flatMap(([site, id]) => (ids.has(id) ? [] : [`budowa ${site} wskazuje nieistniejącego klienta ${id}`])),
    ];
  },
};

describe("zbieżność Pracy: klienci (Z-17.9)", () => {
  it("losowe przebiegi na 2–3 telefonach", () => {
    fc.assert(convergenceProperty(clients), { numRuns: convergenceRuns() });
  });

  it("obowiązkowy: telefon zmieniony na A i notatka na B tego samego klienta — oba pola zostają, wynik równy", () => {
    const steps: Step<Op>[] = [
      { k: "op", d: 0, op: { k: "add", id: "c0a", name: "Kowalski", created: 1000 } },
      { k: "deliver", from: 0, to: 1, n: 10 },
      { k: "op", d: 0, op: { k: "field", id: "c0a", field: "phone", value: "600 100 200" } },
      { k: "op", d: 1, op: { k: "field", id: "c0a", field: "note", value: "stały klient" } },
    ];
    expect(runScript(clients, steps)).toEqual({ ok: true });
  });
});

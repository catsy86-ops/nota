import { afterEach, describe, expect, it } from "vitest";
import fc from "fast-check";
import * as Y from "yjs";
import { fromB64u, toB64u } from "@/lib/vault";
import { packPending, RelayProvider, takeBatch, type RelayState, type RelayStatus, type RelayStore } from "./relayProvider";
import { cleanPeerHead } from "./relayHeadCompare";
import { MAX_ENTRY_CHARS, MAX_ENTRY_RAW_BYTES } from "./relayLimits";
import { deriveRelayKeys, openBytes, relayAad, sealBytes, type RelayKeys } from "./relayKeys";

/**
 * 4.7 planu dopracowania: własności wiadomości przekaźnika. Przykłady (paczki, epoki, cofnięcia) są w `relayProvider.test.ts`
 * i `relayRollback.test.ts`; tu losowe porcje, uszkodzone strony serwera i losowa kolejność wysyłek z przerwami w sieci.
 */
const keysOnce = deriveRelayKeys("ABCDEFGHJKMN", 1000);
const running = new Set<RelayProvider>();
afterEach(() => { for (const p of running) p.stop(); running.clear(); });

class MemStore implements RelayStore {
  pending: Uint8Array | null = null;
  state: RelayState = { cursor: 0, compactedAt: 0 };
  loadPending = async () => this.pending;
  savePending = async (b: Uint8Array | null) => { this.pending = b; };
  loadState = async () => ({ ...this.state });
  saveState = async (s: RelayState) => { this.state = { ...s }; };
}
type Entry = { seq: unknown; data: unknown };
/** Serwer jednego pokoju: strony po `page` wpisów, migawka zastępuje wpisy do `upto`; `down` = brak sieci. */
function server(page = 3) {
  const s = {
    entries: [] as Entry[], last: 0, down: false, override: null as unknown, pulls: 0,
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
      if (s.down) throw new TypeError("Failed to fetch");
      const body = init?.body ? JSON.parse(String(init.body)) as { data: string; upto: number } : null;
      if (init?.method === "POST") { s.entries.push({ seq: ++s.last, data: body!.data }); return json(200, { seq: s.last, last: s.last, epoch: "e1" }); }
      if (init?.method === "PUT") { s.entries = [{ seq: body!.upto, data: body!.data }, ...s.entries.filter((e) => (e.seq as number) > body!.upto)]; return json(200, { seq: body!.upto, last: s.last, epoch: "e1" }); }
      // Bezpiecznik testu: po 3000 pobraniach serwer zaczyna odpowiadać dobrze, żeby pętla klienta nie zawiesiła przebiegu.
      if (++s.pulls > 3000) s.override = null;
      if (s.override !== null) return json(200, s.override);
      if (s.last === 0) return json(404, { error: "Nie ma takiego pokoju" });
      const after = s.entries.filter((e) => (e.seq as number) > Number(new URL(String(input)).searchParams.get("since")));
      return json(200, { entries: after.slice(0, page), last: s.last, hasMore: after.length > page, epoch: "e1" });
    }) as typeof fetch,
  };
  return s;
}
async function connect(keys: RelayKeys, srv: ReturnType<typeof server>, doc: Y.Doc, store: MemStore, maxEntryBytes?: number) {
  const statuses: RelayStatus[] = [];
  const provider = new RelayProvider({ baseUrl: "https://relay.test", keys, doc, store, fetch: srv.fetch, flushMs: 60_000, onStatus: (s) => statuses.push(s), ...(maxEntryBytes ? { maxEntryBytes } : {}) });
  running.add(provider);
  await provider.start();
  return { provider, statuses };
}
const items = (doc: Y.Doc) => doc.getMap("m").toJSON();

/** Aktualizacje kilku urządzeń, każde dopisuje swoje klucze i czasem widzi cudze zmiany. */
const edits = fc.array(fc.record({ d: fc.nat(2), key: fc.constantFrom("a", "b", "c"), v: fc.string({ maxLength: 30 }), sees: fc.boolean(), remove: fc.boolean() }), { minLength: 1, maxLength: 20 });
function updatesOf(ops: { d: number; key: string; v: string; sees: boolean; remove: boolean }[]) {
  const docs = [0, 1, 2].map((i) => { const doc = new Y.Doc(); doc.clientID = 100 + i; return doc; });
  const out: Uint8Array[] = [];
  docs.forEach((doc) => doc.on("update", (u: Uint8Array, origin: unknown) => { if (origin !== "wymiana") out.push(u); }));
  for (const op of ops) {
    if (op.sees) docs.forEach((other) => { if (other !== docs[op.d]) Y.applyUpdate(docs[op.d], Y.encodeStateAsUpdate(other), "wymiana"); });
    const map = docs[op.d].getMap("m");
    if (op.remove) map.delete(op.key); else map.set(op.key, op.v);
  }
  return out;
}
const merged = (parts: readonly Uint8Array[]) => { const doc = new Y.Doc(); for (const p of parts) Y.applyUpdate(doc, p); return doc; };

describe("porcje wysyłki (4.7)", () => {
  it("takeBatch: porcja i reszta to całość w tej samej kolejności, porcja mieści się w limicie albo jest pojedyncza", () => {
    fc.assert(fc.property(fc.array(fc.uint8Array({ maxLength: 20 }), { maxLength: 12 }), fc.nat(60), (parts, max) => {
      const { batch, rest } = takeBatch(parts, max);
      expect([...batch, ...rest]).toEqual(parts);
      expect(batch.length > 0).toBe(parts.length > 0);
      if (batch.length > 1) expect(batch.reduce((n, p) => n + p.length, 0)).toBeLessThanOrEqual(max);
      if (rest.length && batch.length) expect(batch.reduce((n, p) => n + p.length, 0) + rest[0].length).toBeGreaterThan(max);
    }), { numRuns: 300, seed: 47 });
  });

  it("packPending: porcje w dowolnej kolejności dają ten sam dokument; za duża bywa tylko zmiana jednego autora", () => {
    fc.assert(fc.property(edits, fc.integer({ min: 20, max: 400 }), fc.infiniteStream(fc.nat()), (ops, max, order) => {
      const updates = updatesOf(ops);
      const packed = packPending(updates, max);
      for (const p of packed) if (p.length > max) expect(Y.parseUpdateMeta(p).to.size).toBeLessThanOrEqual(1);
      const mixed = packed.map((p) => ({ p, r: order.next().value })).sort((a, b) => a.r - b.r).map((x) => x.p);
      const want = merged(updates);
      const got = merged(mixed);
      expect(items(got)).toEqual(items(want));
      expect(Y.encodeStateVector(got)).toEqual(Y.encodeStateVector(want));
    }), { numRuns: 200, seed: 47 });
  });
});

describe("szyfrowanie wpisu (4.7)", () => {
  it("wraca bajt w bajt; zmiana dowolnego bajtu, ucięcie albo inny pokój — odmowa, nigdy inne dane", async () => {
    const keys = await keysOnce;
    const aad = relayAad(keys.roomId);
    await fc.assert(fc.asyncProperty(fc.uint8Array({ maxLength: 200 }), fc.nat(), fc.integer({ min: 1, max: 255 }), async (plain, at, flip) => {
      const sealed = await sealBytes(keys.dataKey, plain, aad);
      expect(await openBytes(keys.dataKey, sealed, aad)).toEqual(plain);
      // Wzór na limit surowych bajtów (`MAX_ENTRY_RAW_BYTES`) zakłada tę długość.
      expect(sealed.length).toBe(Math.ceil(((plain.length + 28) * 4) / 3));
      const raw = fromB64u(sealed);
      const bad = raw.slice();
      bad[at % bad.length] ^= flip;
      await expect(openBytes(keys.dataKey, toB64u(bad), aad)).rejects.toThrow();
      await expect(openBytes(keys.dataKey, toB64u(raw.slice(0, at % raw.length)), aad)).rejects.toThrow();
      await expect(openBytes(keys.dataKey, sealed, relayAad("f".repeat(64)))).rejects.toThrow();
    }), { numRuns: 100, seed: 47 });
    expect(Math.ceil(((MAX_ENTRY_RAW_BYTES + 28) * 4) / 3)).toBeLessThanOrEqual(MAX_ENTRY_CHARS);
  });
});

describe("odpowiedzi serwera (4.7)", () => {
  type Damage = "cudzy klucz" | "nie base64" | "nie tekst" | "stary numer" | "numer tekstem" | "null" | "nie Yjs";
  const damage = fc.constantFrom<Damage>("cudzy klucz", "nie base64", "nie tekst", "stary numer", "numer tekstem", "null", "nie Yjs");

  it("zły wpis zatrzymuje pobieranie na nim: wcześniejsze wchodzą, kursor staje, a po naprawie serwera reszta dochodzi", async () => {
    const keys = await keysOnce;
    const foreign = await deriveRelayKeys("ZZZZZZZZZZZZ", 1000);
    const aad = relayAad(keys.roomId);
    await fc.assert(fc.asyncProperty(edits, fc.nat(), damage, async (ops, pick, kind) => {
      const updates = updatesOf(ops.map((o) => ({ ...o, sees: true })));
      fc.pre(updates.length > 0);
      const good = await Promise.all(updates.map(async (u, i): Promise<Entry> => ({ seq: i + 1, data: await sealBytes(keys.dataKey, u, aad) })));
      const at = pick % good.length;
      const broken: Record<Damage, unknown> = {
        "cudzy klucz": { seq: at + 1, data: await sealBytes(foreign.dataKey, updates[at], aad) }, "nie base64": { seq: at + 1, data: "@@@" },
        "nie tekst": { seq: at + 1, data: 5 }, "stary numer": { seq: at, data: good[at].data }, "numer tekstem": { seq: String(at + 1), data: good[at].data },
        null: null, "nie Yjs": { seq: at + 1, data: await sealBytes(keys.dataKey, new Uint8Array([255, 255, 255, 255, 255]), aad) },
      };
      const srv = server(100);
      srv.last = good.length;
      srv.override = { entries: good.map((e, i) => (i === at ? broken[kind] : e)), last: good.length, hasMore: false, epoch: "e1" };
      const doc = new Y.Doc();
      const { provider } = await connect(keys, srv, doc, new MemStore());
      await provider.settle();
      expect(provider.currentStatus).toBe("error");
      expect(provider.cursor).toBe(at);
      expect(items(doc)).toEqual(items(merged(updates.slice(0, at))));

      srv.override = null;
      srv.entries = good;
      provider.sync();
      await provider.settle();
      expect(provider.currentStatus).toBe("online");
      expect(items(doc)).toEqual(items(merged(updates)));
      provider.stop();
    }), { numRuns: 40, seed: 47 });
  });

  it("dowolny JSON zamiast strony: dokument bez zmian, a późniejsza zmiana lokalna wychodzi, gdy serwer wróci do siebie", async () => {
    const keys = await keysOnce;
    const page = fc.oneof(fc.jsonValue(), fc.record({ entries: fc.oneof(fc.jsonValue(), fc.array(fc.jsonValue(), { minLength: 1, maxLength: 3 })), last: fc.oneof(fc.nat(), fc.string(), fc.constant(null)), hasMore: fc.jsonValue(), epoch: fc.jsonValue() }));
    await fc.assert(fc.asyncProperty(page, async (raw) => {
      const srv = server();
      srv.override = raw;
      const doc = new Y.Doc();
      const { provider } = await connect(keys, srv, doc, new MemStore());
      await provider.settle();
      expect(items(doc)).toEqual({});
      expect(provider.cursor).toBe(0);
      expect(srv.pulls).toBeLessThanOrEqual(1000); // `MAX_PULL_PAGES`: ciągłe `hasMore` z pustą stroną
      doc.getMap("m").set("po", "awarii");
      srv.override = null;
      provider.sync();
      expect(await provider.settle()).toBe(true);
      expect(srv.entries.length).toBeGreaterThan(0);
      provider.stop();
    }), { numRuns: 60, seed: 47 });
  });

  // `last` poniżej zera jest zawsze mniejsze od kursora: dawniej reset za resetem, bez przerwy między pobraniami.
  it("ujemne `last` od serwera nie wpędza klienta w pętlę pobrań", async () => {
    const srv = server();
    srv.override = { entries: [], last: -1, hasMore: false };
    const { provider } = await connect(await keysOnce, srv, new Y.Doc(), new MemStore());
    await provider.settle();
    provider.stop();
    expect(srv.pulls).toBeLessThan(20);
  });

  it("serwer, który zmienia epokę przy każdej odpowiedzi, nie wpędza klienta w pętlę pobrań", async () => {
    const srv = server();
    let n = 0;
    srv.override = { entries: [], last: 0, hasMore: false, get epoch() { return (++n).toString(16).padStart(32, "0"); } };
    const { provider } = await connect(await keysOnce, srv, new Y.Doc(), new MemStore());
    await provider.settle();
    provider.sync(); // pierwsza odpowiedź tylko zapamiętuje epokę
    await provider.settle();
    provider.stop();
    expect(srv.pulls).toBeGreaterThan(1);
    expect(srv.pulls).toBeLessThan(20);
  });

  it("cleanPeerHead: z dowolnej deklaracji sąsiada zostają najwyżej trzy sprawdzone pola", () => {
    const near = fc.record({ epoch: fc.oneof(fc.constant("0".repeat(32)), fc.jsonValue()), last: fc.oneof(fc.nat(), fc.jsonValue(), fc.double()), u: fc.oneof(fc.constant("0a0b0c0d"), fc.jsonValue()), extra: fc.jsonValue() });
    fc.assert(fc.property(fc.oneof(fc.anything(), near), (raw) => {
      const out = cleanPeerHead(raw);
      if (out === null) return;
      expect(Object.keys(out).sort()).toEqual(["epoch", "last", "u"]);
      expect(out.epoch).toMatch(/^[0-9a-f]{32}$/);
      expect(out.u).toMatch(/^[0-9a-f]{8}$/);
      expect(Number.isSafeInteger(out.last) && out.last >= 0).toBe(true);
    }), { numRuns: 500, seed: 47 });
  });
});

describe("wymiana przez przekaźnik (4.7)", () => {
  type Step = { k: "edit"; d: number; key: string } | { k: "sync"; d: number } | { k: "restart"; d: number } | { k: "net"; down: boolean };
  const dev = fc.nat(2);
  const step: fc.Arbitrary<Step> = fc.oneof(
    { weight: 5, arbitrary: fc.record({ k: fc.constant("edit" as const), d: dev, key: fc.constantFrom("a", "b", "c") }) },
    { weight: 3, arbitrary: fc.record({ k: fc.constant("sync" as const), d: dev }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("restart" as const), d: dev }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("net" as const), down: fc.boolean() }) },
  );

  it("trzy telefony, przerwy w sieci i ponowne uruchomienia: na końcu wszyscy mają to samo i żaden wpis nie zginął", async () => {
    const keys = await keysOnce;
    await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 5, maxLength: 25 }), fc.constantFrom(undefined, 80), async (steps, maxEntry) => {
      const srv = server();
      const phones = await Promise.all([0, 1, 2].map(async (i) => {
        const doc = new Y.Doc();
        doc.clientID = 10 + i;
        const store = new MemStore();
        return { doc, store, ...(await connect(keys, srv, doc, store, maxEntry)) };
      }));
      const added: string[] = [];
      for (const [i, s] of steps.entries()) {
        if (s.k === "net") { srv.down = s.down; continue; }
        const p = phones[s.d];
        if (s.k === "edit") {
          p.doc.getMap("m").set(s.key, `${s.d}-${i}`);
          p.doc.getMap("log").set(`${s.d}-${i}`, true); // osobny klucz na zmianę: jego brak = zgubiona wiadomość
          added.push(`${s.d}-${i}`);
        } else if (s.k === "sync") { p.provider.sync(); await p.provider.settle(); }
        else {
          // Zamknięcie i otwarcie aplikacji: dokument z dysku w nowym `Y.Doc`, kolejka i kursor z magazynu.
          p.provider.stop();
          await new Promise((r) => setTimeout(r, 0));
          const doc = new Y.Doc();
          doc.clientID = 1000 + i;
          Y.applyUpdate(doc, Y.encodeStateAsUpdate(p.doc));
          Object.assign(p, { doc }, await connect(keys, srv, doc, p.store, maxEntry));
        }
      }
      srv.down = false;
      for (let round = 0; round < 2; round++) for (const p of phones) { p.provider.sync(); expect(await p.provider.settle()).toBe(true); }
      for (const p of phones) {
        expect(Object.keys(p.doc.getMap("log").toJSON()).sort()).toEqual([...added].sort());
        expect(items(p.doc)).toEqual(items(phones[0].doc));
        p.provider.stop();
      }
    }), { numRuns: 40, seed: 47 });
  }, 60_000);
});

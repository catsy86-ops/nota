import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { withDelta } from "../../scripts/sw-trusted-types.mjs";

// `public/sw-delta.js` z atrapą pamięci: plik nowej wersji złożony z poprzedniego zamiast pobrania.
const SOURCE = readFileSync(resolve(__dirname, "../../public/sw-delta.js"), "utf8");
const ORIGIN = "http://localhost";
const PRECACHE = `workbox-precache-v2-${ORIGIN}/`;
const sha = (s: string) => createHash("sha256").update(s).digest().subarray(0, 12).toString("base64");

function load(server: Record<string, string>, cached: Record<string, string>, cacheName = PRECACHE) {
  const fetched: string[] = [];
  const store = new Map(Object.entries(cached).map(([f, t]) => [`${ORIGIN}/${f}`, t]));
  const caches = {
    has: async (n: string) => n === cacheName,
    open: async () => ({
      keys: async () => [...store.keys()].map((url) => ({ url })),
      match: async (r: { url: string }) => new Response(store.get(r.url), { headers: { "content-type": "text/javascript", "content-encoding": "br", "content-length": "3" } }),
    }),
  };
  const self = {
    location: { href: `${ORIGIN}/sw.js`, origin: ORIGIN }, registration: { scope: `${ORIGIN}/` },
    __NOTKI_DELTA: Object.fromEntries(Object.entries(server).map(([f, t]) => [f, sha(t)])),
    fetch: async (r: string | { url: string }) => { const url = typeof r === "string" ? r : r.url; fetched.push(url); return new Response(server[url.slice(ORIGIN.length + 1)] ?? "obce"); },
  };
  new Function("self", "caches", SOURCE)(self, caches);
  return { get: (f: string) => self.fetch({ url: f.startsWith("http") ? f : `${ORIGIN}/${f}` }), fetched };
}

const OLD = { "assets/Praca-AAAAAAAA.js": 'import"./start-AAAA-AA1.js";const css="assets/Praca-AAAAAAA2.css";praca()', "assets/start-AAAA-AA1.js": "stary()" };
const NEW = { "assets/Praca-BBBBBBBB.js": 'import"./start-BB_BBB-1.js";const css="assets/Praca-BBBBBBB2.css";praca()', "assets/start-BB_BBB-1.js": "nowy()", "assets/Praca-BBBBBBB2.css": "a{}" };

describe("sw-delta (46a)", () => {
  it("plik, w którym zmieniły się tylko nazwy, powstaje z poprzedniej wersji", async () => {
    const w = load(NEW, OLD);
    const r = await w.get("assets/Praca-BBBBBBBB.js");
    expect(await r.text()).toBe(NEW["assets/Praca-BBBBBBBB.js"]);
    expect(w.fetched).toEqual([]);
    expect(r.headers.get("content-type")).toBe("text/javascript");
    expect(r.headers.has("content-encoding") || r.headers.has("content-length")).toBe(false);
  });

  it("zmieniony, nowy i cudzy plik idą z sieci", async () => {
    const w = load(NEW, OLD);
    expect(await (await w.get("assets/start-BB_BBB-1.js")).text()).toBe("nowy()");
    await w.get("assets/Praca-BBBBBBB2.css");
    await w.get("https://obca.pl/assets/Praca-BBBBBBBB.js");
    await w.get("index.html");
    expect(w.fetched).toHaveLength(4);
  });

  it("dwie paczki o tej samej nazwie: bez zgadywania, zwykłe pobranie", async () => {
    const twice = { ...NEW, "assets/start-CCCCCCCC.js": "drugi()" };
    const w = load(twice, OLD);
    expect(await (await w.get("assets/Praca-BBBBBBBB.js")).text()).toBe(NEW["assets/Praca-BBBBBBBB.js"]);
    expect(w.fetched).toHaveLength(1);
  });

  it("uszkodzona kopia w pamięci nie przechodzi kontroli skrótu", async () => {
    const w = load(NEW, { ...OLD, "assets/Praca-AAAAAAAA.js": "ucięte" });
    expect(await (await w.get("assets/Praca-BBBBBBBB.js")).text()).toBe(NEW["assets/Praca-BBBBBBBB.js"]);
    expect(w.fetched).toHaveLength(1);
  });

  it("bierze też pliki spoza precache", async () => {
    const w = load(NEW, OLD, "static-assets");
    await w.get("assets/Praca-BBBBBBBB.js");
    expect(w.fetched).toEqual([]);
  });

  it("lista skrótów dopisuje się raz", () => {
    const out = withDelta("sw", { "assets/a-12345678.js": "x" });
    expect(out).toBe('self.__NOTKI_DELTA={"assets/a-12345678.js":"x"};\nsw');
    expect(withDelta(out, {})).toBe(out);
  });
});

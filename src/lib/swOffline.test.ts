import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { WORK_FILES, withFileLists } from "../../scripts/sw-trusted-types.mjs";

// `public/sw-offline.js` uruchomiony z atrapą `self` i Cache Storage: liczenie, dociąganie i podawanie plików.
const SOURCE = readFileSync(resolve(__dirname, "../../public/sw-offline.js"), "utf8");
const ORIGIN = "http://localhost";
const PRECACHE = `workbox-precache-v2-${ORIGIN}/`;

function loadWorker(opts: { serve?: (url: string) => Response | Error; windows?: number; saveData?: boolean } = {}) {
  const on = new Map<string, (e: unknown) => void>();
  const stores = new Map<string, Map<string, Response>>();
  const storeOf = (n: string) => { let m = stores.get(n); if (!m) stores.set(n, m = new Map()); return m; };
  const caches = {
    match: async (url: string) => { for (const m of stores.values()) { const hit = m.get(url); if (hit) return hit.clone(); } return undefined; },
    has: async (n: string) => stores.has(n),
    open: async (n: string) => (storeOf(n), {
      keys: async () => [...storeOf(n).keys()].map((url) => ({ url })),
      put: async (url: string, r: Response) => { storeOf(n).set(url, r); },
      match: async (url: string) => storeOf(n).get(url),
      delete: async (url: string) => storeOf(n).delete(url),
    }),
  };
  const fetched: string[] = [];
  const fetch = async (req: string | { url: string }) => {
    const url = typeof req === "string" ? req : req.url;
    fetched.push(url);
    const r = opts.serve?.(url) ?? new Response("kod", { status: 200, headers: { "content-type": "text/javascript" } });
    if (r instanceof Error) throw r;
    return r;
  };
  const self = {
    location: { href: `${ORIGIN}/sw.js`, origin: ORIGIN }, registration: { scope: `${ORIGIN}/` },
    __NOTKI_FILES: [{ url: "index.html", revision: "r1" }, { url: "assets/a-1.js", revision: null }],
    __NOTKI_WORK: [{ url: "assets/PlansView-2.js", revision: null }, { url: "fonts/protokol-bold.ttf", revision: "f2" }],
    navigator: { connection: { saveData: opts.saveData ?? false } },
    clients: { matchAll: async () => Array.from({ length: opts.windows ?? 1 }, () => ({})) },
    addEventListener: (t: string, fn: (e: unknown) => void) => { on.set(t, fn); },
  };
  new Function("self", "caches", "fetch", SOURCE)(self, caches, fetch);
  const send = (type: string) => new Promise<Record<string, unknown> | null>((res) => {
    on.get("message")!({ data: { type }, ports: [{ postMessage: res }], waitUntil: () => {} });
  });
  async function get(path: string) {
    let response: Promise<Response> | null = null;
    const waits: Promise<unknown>[] = [];
    let stopped = false;
    on.get("fetch")!({ request: { method: "GET", url: `${ORIGIN}/${path}` }, stopImmediatePropagation: () => { stopped = true; }, respondWith: (p: Promise<Response>) => { response = p; }, waitUntil: (p: Promise<unknown>) => { waits.push(p); } });
    const r = response ? await (response as Promise<Response>) : null;
    await Promise.all(waits);
    return { r, stopped };
  }
  const run = async (type: "install" | "activate") => { const waits: Promise<unknown>[] = []; on.get(type)!({ waitUntil: (p: Promise<unknown>) => { waits.push(p); } }); await Promise.all(waits); };
  return { send, get, run, storeOf, fetched, has: (n: string) => stores.has(n) };
}
const ok = (text = "x") => new Response(text);
const FONT = `${ORIGIN}/fonts/protokol-bold.ttf?__WB_REVISION__=f2`;

describe("sw-offline (2.7)", () => {
  it("liczy pliki swojej wersji; plik z `revision` ma w pamięci klucz Workboxa", async () => {
    const w = loadWorker();
    expect(await w.send("OFFLINE_STATUS")).toEqual({ total: 2, have: 0, workTotal: 2, workHave: 0 });
    w.storeOf(PRECACHE).set(`${ORIGIN}/index.html?__WB_REVISION__=r1`, ok());
    w.storeOf(PRECACHE).set(`${ORIGIN}/assets/stary-9.js`, ok());
    expect(await w.send("OFFLINE_STATUS")).toMatchObject({ have: 1 });
  });

  it("dociąga braki", async () => {
    const w = loadWorker();
    expect(await w.send("OFFLINE_FILL")).toEqual({ total: 2, have: 1, workTotal: 2, workHave: 2 });
    expect([...w.storeOf("work-files").keys()].sort()).toEqual([`${ORIGIN}/assets/PlansView-2.js`, FONT]);
  });

  it.each([[1, []], [2, [`${ORIGIN}/assets/PlansView-1.js`]]])("przejęcie sprząta pliki poprzedniej wersji (otwarte karty: %i)", async (windows, kept) => {
    const w = loadWorker({ windows });
    w.storeOf("work-files").set(`${ORIGIN}/assets/PlansView-1.js`, ok());
    w.storeOf("work-files").set(`${ORIGIN}/assets/PlansView-2.js`, ok());
    await w.run("activate");
    expect([...w.storeOf("work-files").keys()]).toEqual([`${ORIGIN}/assets/PlansView-2.js`]);
    expect([...w.storeOf("static-assets").keys()]).toEqual(kept);
  });

  it("plik z `revision` dociąga tylko wtedy, gdy serwer ma tę samą wersję", async () => {
    const serve = (rev: string) => (url: string) => url.endsWith("/sw.js") ? ok(`[{url:"index.html",revision:"${rev}"}]`) : new Response("<html>", { headers: { "content-type": url.endsWith(".html") ? "text/html" : "text/javascript" } });
    expect(await loadWorker({ serve: serve("r1") }).send("OFFLINE_FILL")).toMatchObject({ have: 2 });
    const newer = loadWorker({ serve: serve("r2") });
    expect(await newer.send("OFFLINE_FILL")).toMatchObject({ have: 1 });
    expect(newer.fetched).not.toContain(`${ORIGIN}/index.html`);
  });

  it("korzysta z plików, które telefon miał przed 2.7; starą czcionkę podaje tylko bez sieci", async () => {
    const offline = { serve: () => new TypeError("Failed to fetch") };
    const w = loadWorker(offline);
    w.storeOf("static-assets").set(`${ORIGIN}/assets/PlansView-2.js`, ok("plany"));
    w.storeOf("pdf-fonts").set(`${ORIGIN}/fonts/protokol-bold.ttf`, ok("stara"));
    expect(await (await w.get("assets/PlansView-2.js")).r!.text()).toBe("plany");
    expect(await (await w.get("fonts/protokol-bold.ttf")).r!.text()).toBe("stara");
    expect(await w.send("OFFLINE_STATUS")).toMatchObject({ workHave: 1 });
    const net = loadWorker();
    net.storeOf("pdf-fonts").set(`${ORIGIN}/fonts/protokol-bold.ttf`, ok("stara"));
    expect(await (await net.get("fonts/protokol-bold.ttf")).r!.text()).toBe("kod");
    expect(net.storeOf("work-files").has(FONT)).toBe(true);
  });

  it("aktualizacja pobiera pliki Pracy tylko tam, gdzie był komplet, i nie przy oszczędzaniu danych", async () => {
    // Same Plany z pobierania w tle: ktoś, kto pisze tylko notatki.
    const notes = loadWorker();
    notes.storeOf("work-files").set(`${ORIGIN}/assets/PlansView-1.js`, ok());
    await notes.run("install");
    expect(notes.fetched).toEqual([]);

    const update = loadWorker();
    update.storeOf("work-ready");
    await update.run("install");
    expect(await update.send("OFFLINE_STATUS")).toMatchObject({ workHave: 2 });

    const saving = loadWorker({ saveData: true });
    saving.storeOf("work-ready");
    await saving.run("install");
    expect(saving.fetched).toEqual([]);

    const offline = loadWorker({ serve: () => new TypeError("Failed to fetch") });
    offline.storeOf("work-ready");
    await expect(offline.run("install")).resolves.toBeUndefined();
  });

  it("znacznik kompletu powstaje dopiero przy komplecie", async () => {
    const w = loadWorker();
    await w.send("OFFLINE_STATUS");
    expect(w.has("work-ready")).toBe(false);
    await w.send("OFFLINE_FILL");
    expect(w.has("work-ready")).toBe(true);
  });

  it("dwie prośby naraz pobierają raz", async () => {
    const w = loadWorker();
    await Promise.all([w.send("OFFLINE_FILL"), w.send("OFFLINE_FILL")]);
    expect(w.fetched.filter((u) => u.includes("PlansView"))).toHaveLength(1);
  });

  it("strona aplikacji zamiast pliku, zerwana sieć i brak miejsca nie udają gotowości", async () => {
    const html = loadWorker({ serve: () => new Response("<html>", { headers: { "content-type": "text/html" } }) });
    expect(await html.send("OFFLINE_FILL")).toMatchObject({ workHave: 0, error: "network" });
    const net = loadWorker({ serve: () => new TypeError("Failed to fetch") });
    expect(await net.send("OFFLINE_FILL")).toMatchObject({ workHave: 0, error: "network" });
    const full = loadWorker({ serve: () => Object.assign(new Error("pełno"), { name: "QuotaExceededError" }) });
    expect(await full.send("OFFLINE_FILL")).toMatchObject({ error: "quota" });
  });

  it("plik Pracy podaje z pamięci, a pobrany po drodze odkłada; reszty nie przejmuje", async () => {
    const w = loadWorker();
    expect((await w.get("assets/PlansView-2.js")).r?.status).toBe(200);
    expect((await w.get("assets/PlansView-2.js")).stopped).toBe(true);
    expect(w.fetched).toHaveLength(1);
    expect(await w.get("assets/a-1.js")).toEqual({ r: null, stopped: false });
  });
});

describe("listy plików w sw.js", () => {
  const dist = ["jspdf.es.min", "pdfWriter", "handoverPdf", "reportPdf", "jobPdf", "PlansView", "dxf.worker", "dxfClient", "dxfImport", "dxfHandlers", "dxfDraw", "planExport", "pinJournal", "detectClient", "planDetect", "planDetect.worker"].map((n) => `assets/${n}-x1.js`).concat("fonts/protokol-bold.ttf", "assets/inne-x1.js");
  const sw = 'a(),s.precacheAndRoute([{url:"assets/inne-x1.js",revision:null}],{})';
  it("dopisuje obie listy raz", () => {
    const out = withFileLists(sw, dist, () => "abc");
    expect(out).toContain("precacheAndRoute(self.__NOTKI_FILES=[{url:");
    expect(out).toContain('{"url":"assets/PlansView-x1.js","revision":null}');
    expect(out).toContain('{"url":"fonts/protokol-bold.ttf","revision":"abc"}');
    expect(out.split("\n")[0]).not.toContain("inne-x1");
    expect(withFileLists(out, dist)).toBe(out);
  });
  it("przerywa build, gdy zmienił się kształt sw.js albo zniknęła część", () => {
    expect(() => withFileLists("nic", dist)).toThrow(/precacheAndRoute/);
    expect(() => withFileLists(sw, dist.filter((f) => !f.includes("PlansView")))).toThrow(/PlansView/);
    expect(WORK_FILES.length).toBeGreaterThan(5);
  });
});

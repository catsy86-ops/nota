import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PushItem } from "./schedule";
import { contentKey, deletePushKeys, sealItem, takeResendRequest } from "./seal";
import { logNotify, NOTIFY_LOG_MAX, notifyEventOf, PUSH_LOG_LOCK } from "./history";

// `public/sw-notifications.js` uruchomiony z atrapą `self` (zdarzenie `push`, S3.1).
const SOURCE = readFileSync(resolve(__dirname, "../../../public/sw-notifications.js"), "utf8");

function loadWorker(visible = false, opts: { locks?: unknown; slowCache?: boolean } = {}) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const shown: { title: string; options: NotificationOptions & { actions?: { action: string }[]; data?: { url: string } } }[] = [];
  const self = {
    addEventListener: (type: string, fn: (e: unknown) => void) => { handlers[type] = fn; },
    clients: { matchAll: async () => (visible ? [{ visibilityState: "visible" }] : []) },
    registration: { showNotification: vi.fn(async (title: string, options: never) => { shown.push({ title, options }); }) },
    navigator: { locks: opts.locks },
  };
  const cache = new Map<string, Response>();
  const pause = () => (opts.slowCache ? new Promise((r) => setTimeout(r, 20)) : Promise.resolve());
  const caches = { open: async () => ({ match: async (k: string) => { await pause(); return cache.get(k)?.clone(); }, put: async (k: string, r: Response) => { await pause(); cache.set(k, r); } }) };
  new Function("self", "caches", "indexedDB", "crypto", SOURCE)(self, caches, indexedDB, crypto);
  async function push(data: unknown) {
    let waited: Promise<unknown> = Promise.resolve();
    handlers.push({ data: { json: () => data }, waitUntil: (p: Promise<unknown>) => { waited = p; } });
    await waited;
  }
  /** Kliknięcie powiadomienia bez otwartej karty: zwraca adres, pod którym worker otwiera okno. */
  async function click(data: unknown, action = "") {
    const opened: string[] = [];
    (self as { clients: Record<string, unknown> }).clients.openWindow = async (u: string) => { opened.push(u); };
    let waited: Promise<unknown> = Promise.resolve();
    handlers.notificationclick({ notification: { close: () => {}, data }, action, waitUntil: (p: Promise<unknown>) => { waited = p; } });
    await waited;
    return opened;
  }
  return { push, shown, click, cache, caches };
}

const item = (over: Partial<PushItem> = {}): PushItem => ({ key: "n:abc:1", at: Date.now() + 60_000, title: "Kupić rury", body: "Hurtownia", url: "/notatka/abc", snooze: true, ...over });
const wire = (s: { key: string; enc: string }) => ({ v: 1, key: s.key, enc: s.enc });

beforeEach(async () => {
  await deletePushKeys();
});

describe("sw-notifications: push zaszyfrowany (S3.1)", () => {
  it("przy widocznej aplikacji milczy, ale alarm przed zmianą i koniec zmiany pokazuje (przegląd 29.12, T5)", async () => {
    const { key } = await contentKey();
    const w = loadWorker(true);
    await w.push(wire(await sealItem(key, item())));
    expect(w.shown).toHaveLength(0);
    await w.push(wire(await sealItem(key, item({ key: "a:2026-10-15", title: "Zmiana za 60 min" }))));
    await w.push(wire(await sealItem(key, item({ key: "s:2026-10-15", title: "Koniec zmiany" }))));
    expect(w.shown.map((s) => s.title)).toEqual(["Zmiana za 60 min", "Koniec zmiany"]);
  });

  it("poprawna pozycja → powiadomienie z przyciskami notatki", async () => {
    const { key } = await contentKey();
    const w = loadWorker();
    await w.push(wire(await sealItem(key, item())));
    expect(w.shown).toHaveLength(1);
    expect(w.shown[0].title).toBe("Kupić rury");
    expect(w.shown[0].options.body).toBe("Hurtownia");
    expect(w.shown[0].options.actions?.map((a) => a.action)).toEqual(["snooze10", "done"]);
    expect(w.shown[0].options.data?.url).toBe("/notatka/abc");
  });

  it("zły klucz → powiadomienie ogólne i wpis resend", async () => {
    const other = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    await contentKey();
    const w = loadWorker();
    await w.push(wire(await sealItem(other, item())));
    expect(w.shown).toHaveLength(1);
    expect(w.shown[0].title).toBe("NOTKI");
    expect(w.shown[0].options.body).toBe("Masz przypomnienie. Otwórz aplikację.");
    expect(w.shown[0].options.actions).toBeUndefined();
    expect(await takeResendRequest()).toBe(true);
  });

  it("bez klucza i przy widocznej aplikacji — nic nie pokazuje, ale zgłasza resend", async () => {
    const other = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const sealed = await sealItem(other, item());
    const w = loadWorker(true);
    await w.push(wire(sealed));
    expect(w.shown).toHaveLength(0);
    expect(await takeResendRequest()).toBe(true);
  });

  it("u: //zly.host → adres /", async () => {
    const { key } = await contentKey();
    const w = loadWorker();
    await w.push(wire(await sealItem(key, item({ url: "//zly.host" }))));
    expect(w.shown[0].options.data?.url).toBe("/");
  });

  it("stary format bez zmian", async () => {
    const w = loadWorker();
    await w.push({ key: "test:1", title: "Próbne", body: "b", url: "/" });
    expect(w.shown[0].title).toBe("Próbne");
  });
});

describe("sw-notifications: kliknięcie (S1.10)", () => {
  it.each([
    ["//zly.host/x", "/"],
    ["/\\zly.host", "/"],
    ["https://zly.host", "/"],
    ["javascript:alert(1)", "/"],
    ["notatka/abc", "/"],
    ["/notatka/abc", "/notatka/abc"],
  ])("data.url %j otwiera %j", async (url, expected) => {
    const w = loadWorker();
    expect(await w.click({ url })).toEqual([expected]);
  });

  it("brak data.url albo nie-napis → /", async () => {
    const w = loadWorker();
    expect(await w.click({})).toEqual(["/"]);
    expect(await w.click({ url: 5 })).toEqual(["/"]);
  });

  it("akcja z notatką dokleja ?akcja= do oczyszczonego adresu", async () => {
    const w = loadWorker();
    expect(await w.click({ url: "//zly.host", noteId: "abc" }, "done")).toEqual(["/?akcja=done"]);
    // Znacznik mówi stronie, że adres pochodzi z powiadomienia (`src/lib/actionMark.ts`).
    expect(await (await (await w.caches.open()).match("/__action-mark"))!.json()).toMatchObject({ key: "done:abc" });
  });
});

describe("service worker: importScripts tylko z własnych plików (S1.10)", () => {
  it("vite.config.ts i skrypty public/sw-*.js nie ładują kodu spoza źródła", () => {
    const vite = readFileSync(resolve(__dirname, "../../../vite.config.ts"), "utf8");
    const list = /importScripts:\s*\[([^\]]*)\]/.exec(vite)?.[1] ?? "";
    const entries = [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(entries.length).toBeGreaterThan(0);
    for (const e of entries) expect(e).toMatch(/^[\w.-]+\.js$/); // goła nazwa pliku: bez adresu, bez ścieżki w górę
    for (const f of ["sw-notifications.js", "sw-share.js"]) {
      const src = readFileSync(resolve(__dirname, "../../../public", f), "utf8");
      expect(src.replace(/\/\/.*$/gm, "")).not.toMatch(/importScripts\s*\(/);
    }
  });
});

describe("sw-notifications: napis „Odłóż” z ustawienia (C5)", () => {
  it("bez zapisu — „Odłóż 10 min”; z zapisem strony — wybrany napis", async () => {
    const { key } = await contentKey();
    const w = loadWorker();
    await w.push(wire(await sealItem(key, item())));
    expect(w.shown[0].options.actions?.[0]).toMatchObject({ action: "snooze10", title: "Odłóż 10 min" });
    w.cache.set("/__push-snooze", new Response(JSON.stringify({ label: "Odłóż do jutra 9:00" })));
    await w.push(wire(await sealItem(key, item({ key: "n:abc:2" }))));
    expect(w.shown[1].options.actions?.[0]).toMatchObject({ action: "snooze10", title: "Odłóż do jutra 9:00" });
  });
});

describe("sw-notifications: historia powiadomień (C4)", () => {
  it("pokazanie z Web Push i stuknięcie „Gotowe” trafiają do /__push-log", async () => {
    const { key } = await contentKey();
    const w = loadWorker();
    await w.push(wire(await sealItem(key, item())));
    await w.click({ url: "/notatka/abc", noteId: "abc", src: "push" }, "done");
    const res = w.cache.get("/__push-log");
    const log = await res!.clone().json();
    expect(log.map((x: { ev: string; src: string; title: string }) => [x.src, x.ev, x.title])).toEqual([["push", "shown", "Kupić rury"], ["push", "done", ""]]);
    expect(log[0].url).toBe("/notatka/abc");
  });
});

describe("sw-notifications: historia zgodna z history.ts (C4)", () => {
  it("zdarzenie z akcji jak notifyEventOf, najwyżej NOTIFY_LOG_MAX wpisów", async () => {
    const w = loadWorker();
    const actions = ["", "done", "snooze10", "shift-done"];
    for (const a of actions) await w.click({ url: "/", noteId: "n", shiftDay: a === "shift-done" ? "2026-10-14" : undefined, src: "push" }, a);
    const log = await w.cache.get("/__push-log")!.clone().json();
    expect(log.map((x: { ev: string }) => x.ev)).toEqual(actions.map(notifyEventOf));
    for (let i = 0; i < NOTIFY_LOG_MAX + 5; i++) await w.click({ url: "/", src: "push" });
    expect(await w.cache.get("/__push-log")!.clone().json()).toHaveLength(NOTIFY_LOG_MAX);
  });
});

/** Atrapa Web Locks: jedna kolejka na nazwę, wspólna dla strony i workera (`request(name, [opcje], fn)`). */
function fakeLocks() {
  const queues = new Map<string, Promise<unknown>>();
  const names: string[] = [];
  return {
    names,
    request: (name: string, ...rest: unknown[]) => {
      const fn = rest.at(-1) as () => Promise<unknown>;
      names.push(name);
      const run = (queues.get(name) ?? Promise.resolve()).then(fn, fn);
      queues.set(name, run.catch(() => undefined));
      return run;
    },
  };
}

describe("sw-notifications: historia pod wspólną blokadą strony i workera", () => {
  it("zapis ze strony i z workera naraz — oba wpisy zostają", async () => {
    const locks = fakeLocks();
    const w = loadWorker(false, { locks, slowCache: true });
    vi.stubGlobal("caches", w.caches);
    vi.stubGlobal("navigator", { ...navigator, locks });
    try {
      await Promise.all([
        logNotify({ at: 1, src: "tab", ev: "shown", title: "Ze strony" }),
        w.click({ url: "/", src: "push" }, "done"),
      ]);
      const log = await w.cache.get("/__push-log")!.clone().json();
      expect(log.map((x: { ev: string }) => x.ev).sort()).toEqual(["done", "shown"]);
      expect(new Set(locks.names)).toEqual(new Set([PUSH_LOG_LOCK]));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

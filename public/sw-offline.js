// „Gotowe do pracy bez zasięgu” (2.7): worker sam porównuje listę plików swojej wersji z tym, co leży w pamięci.
// Strona nie czyta w tym celu `/sw.js` z sieci, bo dostałaby listę nowszego wydania.
// Listy `{ url, revision }` dopisuje po buildzie `scripts/sw-trusted-types.mjs`:
// - `__NOTKI_FILES` — precache Workboxa,
// - `__NOTKI_WORK` — PDF-y Pracy i Plany: poza precache (budżet), a na budowie potrzebne. Mają własną pamięć bez
//   wygasania, bo `static-assets` kasuje pliki po 60 dniach i po 200 wpisach.
// `revision` mają pliki bez skrótu w nazwie (index.html, czcionki PDF): bez niej telefon trzymałby starą treść.
// Klient: `src/lib/offlineReady.ts` (te same nazwy wiadomości).
const WORK_CACHE = "work-files";
/** Sam znacznik: ten telefon miał już komplet plików Pracy, więc ma go mieć także po aktualizacji. */
const READY_CACHE = "work-ready";
const ASSET_CACHE = "static-assets";
const PRECACHE = `workbox-precache-v2-${self.registration.scope}`;

const absolute = (url) => new URL(url, self.location.href).href;
const fileKey = ({ url, revision }) => {
  const u = new URL(url, self.location.href);
  if (revision) u.searchParams.set("__WB_REVISION__", revision);
  return u.href;
};
const files = () => self.__NOTKI_FILES || [];
const work = () => self.__NOTKI_WORK || [];

async function cachedKeys(name) {
  if (!(await caches.has(name))) return new Set();
  return new Set((await (await caches.open(name)).keys()).map((r) => r.url));
}

async function offlineStatus() {
  const [pre, extra] = await Promise.all([cachedKeys(PRECACHE), cachedKeys(WORK_CACHE)]);
  const workHave = work().filter((f) => extra.has(fileKey(f))).length;
  if (workHave > 0 && workHave === work().length) await caches.open(READY_CACHE);
  return {
    total: files().length,
    have: files().filter((f) => pre.has(fileKey(f))).length,
    workTotal: work().length,
    workHave,
  };
}

/** Strona aplikacji zamiast brakującego pliku (fallback SPA) nie może trafić do pamięci. */
const usable = (r, url) => r.ok && (/\.html$/.test(url) || !(r.headers.get("content-type") || "").includes("text/html"));

/** Plik z sieci do pamięci. Przekierowanej odpowiedzi przeglądarka nie poda jako strony, więc zapisujemy jej kopię. */
async function store(cacheName, file) {
  const url = absolute(file.url);
  // Plik ze skrótem w nazwie mógł już trafić do innej pamięci (wersja sprzed 2.7).
  const known = file.revision ? undefined : await caches.match(url);
  const got = known || (await fetch(url, file.revision ? { cache: "no-cache" } : undefined));
  if (!usable(got, file.url)) throw new Error("bad response");
  const response = got.redirected ? new Response(await got.blob(), { status: 200, headers: got.headers }) : got;
  await (await caches.open(cacheName)).put(fileKey(file), response);
}

/** Pobiera pliki po cztery naraz: telefon na budowie ma słabą sieć, a jeden po drugim trwałby minuty. */
async function storeAll(jobs) {
  let error;
  const next = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      try { await store(...job); } catch (e) {
        if (e && e.name === "QuotaExceededError") { error = "quota"; jobs.length = 0; } else error = error || "network";
      }
    }
  };
  await Promise.all([next(), next(), next(), next()]);
  return error;
}

const missingWork = async () => {
  const extra = await cachedKeys(WORK_CACHE);
  return work().filter((f) => !extra.has(fileKey(f))).map((f) => [WORK_CACHE, f]);
};

/** Pliki poprzedniej wersji. */
async function oldWork() {
  const keep = new Set(work().map(fileKey));
  return [...(await cachedKeys(WORK_CACHE))].filter((u) => !keep.has(u));
}
const openWindows = async () => (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).length;

/** Z brakujących plików bez skrótu w nazwie zostawia te, które serwer ma w tej samej wersji: jego `sw.js` zna ich `revision`. */
async function sameOnServer(list) {
  if (list.length === 0) return [];
  try {
    const source = await (await fetch(self.location.href, { cache: "no-store" })).text();
    return list.filter((f) => source.includes(`"${f.revision}"`));
  } catch { return []; }
}

async function offlineFill() {
  const pre = await cachedKeys(PRECACHE);
  const missing = files().filter((f) => !pre.has(fileKey(f)));
  const safe = [...missing.filter((f) => !f.revision), ...(await sameOnServer(missing.filter((f) => f.revision)))];
  const error = await storeAll([...safe.map((f) => [PRECACHE, f]), ...(await missingWork())]);
  return { ...(await offlineStatus()), ...(error ? { error } : {}) };
}

/** Jedno pobieranie naraz: linia na Budowie i „O aplikacji” mogą poprosić w tej samej chwili. */
let filling = null;

self.addEventListener("message", (event) => {
  const type = event.data && event.data.type;
  const port = event.ports && event.ports[0];
  if (!port || (type !== "OFFLINE_STATUS" && type !== "OFFLINE_FILL")) return;
  const job = type === "OFFLINE_STATUS" ? offlineStatus() : (filling = filling || offlineFill().finally(() => { filling = null; }));
  event.waitUntil(job.then((r) => port.postMessage(r), () => port.postMessage(null)));
});

// Telefon, który miał komplet, ma go mieć także po aktualizacji: nowa wersja pobiera swoje pliki Pracy, zanim przejmie
// aplikację. Kto nie używa Pracy albo oszczędza dane, nic tu nie pobiera. Niepowodzenie nie wstrzymuje instalacji.
self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const saveData = self.navigator && self.navigator.connection && self.navigator.connection.saveData;
    if (!saveData && (await caches.has(READY_CACHE))) await storeAll(await missingWork());
  })().catch(() => {}));
});

// Pliki poprzedniej wersji znikają od razu, bo ta pamięć nie wygasa. Gdy otwartych kart jest więcej, któraś mogła zostać na
// starej wersji: dla niej przechodzą do `static-assets`, skąd poda je zwykła reguła i gdzie same wygasną.
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const old = await oldWork();
    if (old.length === 0) return;
    const [from, to, windows] = await Promise.all([caches.open(WORK_CACHE), caches.open(ASSET_CACHE), openWindows()]);
    for (const url of old) {
      const hit = windows > 1 && /\/assets\//.test(url) && (await from.match(url));
      if (hit) await to.put(url, hit);
      await from.delete(url);
    }
  })().catch(() => {}));
});

// Skrypty z `importScripts` nasłuchują przed Workboxem; `stopImmediatePropagation` zostawia mu tylko cudze żądania.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = event.request.url;
  const file = work().find((f) => absolute(f.url) === url);
  if (!file) return;
  event.stopImmediatePropagation();
  event.respondWith((async () => {
    const key = fileKey(file);
    const keep = (response) => {
      const copy = response.clone();
      event.waitUntil(caches.open(WORK_CACHE).then((c) => c.put(key, copy)).catch(() => {}));
      return response;
    };
    const hit = (await caches.has(WORK_CACHE)) && (await (await caches.open(WORK_CACHE)).match(key));
    if (hit) return hit;
    // Kopia z innej pamięci: ze skrótem w nazwie jest pewna, bez skrótu może być starsza — wtedy tylko bez sieci.
    const known = await caches.match(url);
    if (known && !file.revision) return keep(known);
    try {
      const response = await fetch(event.request);
      return response.status === 200 && usable(response, file.url) ? keep(response) : response;
    } catch (e) {
      if (known) return known;
      throw e;
    }
  })());
});

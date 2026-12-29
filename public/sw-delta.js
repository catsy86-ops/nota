// Mniejsze aktualizacje (46a): zmiana jednej linii zmienia nazwy ok. 300 plików, bo każdy ma w treści nazwy innych.
// Zamiast pobierać taki plik, worker bierze jego poprzednią wersję z pamięci, podmienia nazwy i sprawdza skrót treści.
// Zgodny skrót = dokładnie ten sam plik, co na serwerze. Każda niezgodność albo błąd kończy się zwykłym pobraniem.
// `__NOTKI_DELTA` (`{ "assets/nazwa-HASH.js": skrót }`) dopisuje po buildzie `scripts/sw-trusted-types.mjs`.
(() => {
  const DELTA = self.__NOTKI_DELTA || {};
  const NAME = /([\w.]+(?:-[\w.]+)*)-([\w-]{8})(\.(?:js|css))/g;
  const CACHES = [`workbox-precache-v2-${self.registration.scope}`, "work-files", "static-assets"];
  const network = self.fetch.bind(self);

  /** `store-AbCd1234.js` → `store.js`. */
  const plain = (file) => file.replace(/-[\w-]{8}(\.\w+)$/, "$1");
  const fileOf = (url) => (url.split(/[?#]/)[0].match(/\/(assets\/[^/]+\.(?:js|css))$/) || [])[1];

  /** Nazwa bez skrótu → nazwa w tej wersji. Dwie takie same nazwy nie mówią, o którą chodzi, więc odpadają. */
  const names = new Map();
  for (const file of Object.keys(DELTA)) names.set(plain(file), names.has(plain(file)) ? null : file.slice(7));

  /** Pliki z pamięci według nazwy bez skrótu; czytane raz na życie workera. */
  let oldFiles;
  const readOld = async () => {
    const found = new Map();
    for (const name of CACHES) {
      if (!(await caches.has(name))) continue;
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        const file = fileOf(request.url);
        if (file && !(file in DELTA)) found.set(plain(file), [...(found.get(plain(file)) || []), { cache, request }]);
      }
    }
    return found;
  };

  async function digest(bytes) {
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)).slice(0, 12);
    return btoa(String.fromCharCode(...hash));
  }

  async function rebuild(file) {
    oldFiles = oldFiles || readOld();
    for (const { cache, request } of ((await oldFiles).get(plain(file)) || []).slice(-3)) {
      const old = await cache.match(request);
      if (!old) continue;
      const text = (await old.text()).replace(NAME, (all, name, _hash, ext) => {
        const now = names.get(`assets/${name}${ext}`);
        return now || all;
      });
      const bytes = new TextEncoder().encode(text);
      if ((await digest(bytes)) !== DELTA[file]) continue;
      const headers = new Headers(old.headers);
      // Treść jest już rozpakowana i ma inną długość niż ta z serwera.
      for (const h of ["content-encoding", "content-length", "etag"]) headers.delete(h);
      return new Response(bytes, { status: 200, headers });
    }
    return null;
  }

  // Workbox i `sw-offline.js` pobierają pliki przez globalne `fetch`, więc jedno miejsce wystarcza dla instalacji i późniejszych pobrań.
  self.fetch = async (input, init) => {
    const file = fileOf(typeof input === "string" ? input : input.url);
    if (file && Object.hasOwn(DELTA, file) && new URL(typeof input === "string" ? input : input.url, self.location.href).origin === self.location.origin) {
      const made = await rebuild(file).catch(() => null);
      if (made) return made;
    }
    return network(input, init);
  };
})();

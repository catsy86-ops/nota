import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Zrzuty wyglądu (plan UI/UX 2026-10-25, Faza 0.1): tylko testy @visual, tylko komputer
// (telefon idzie przez `isMobile` w samym pliku). Uruchomienie: `npm run test:visual`.
// Nowe bazowe zrzuty: `npm run test:visual -- --update-snapshots=all` (po przeglądzie różnic). Bez `=all` Playwright
// nadpisuje tylko te, które przekraczają próg (`DIFF_LIMIT` w e2e/helpers/visual.ts).
export default defineConfig({
  ...base,
  // Bez service workera: każdy test pobierałby od nowa całe precache (ok. 900 plików), a przy kilku przeglądarkach
  // naraz połączenia z lokalnym serwerem potrafią wtedy czekać po 10 s i testy padają na limicie czasu.
  // Wyjątek: Ustawienia w `visual.spec.ts` pokazują stan aktualizacji, więc włączają go z powrotem.
  use: { ...base.use, serviceWorkers: "block" },
  grepInvert: undefined,
  grep: /@visual/,
  projects: (base.projects ?? []).filter((p) => p.name === "chromium"),
});

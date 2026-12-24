import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Zrzuty wyglądu (plan UI/UX 2026-10-25, Faza 0.1): tylko testy @visual, tylko komputer
// (telefon idzie przez `isMobile` w samym pliku). Uruchomienie: `npm run test:visual`.
// Nowe bazowe zrzuty: `npm run test:visual -- --update-snapshots=all` (po przeglądzie różnic). Bez `=all` Playwright
// nadpisuje tylko te, które przekraczają próg (`DIFF_LIMIT` w e2e/helpers/visual.ts).
export default defineConfig({
  ...base,
  grepInvert: undefined,
  grep: /@visual/,
  projects: (base.projects ?? []).filter((p) => p.name === "chromium"),
});

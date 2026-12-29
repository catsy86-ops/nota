import { expect, type Page } from "@playwright/test";
import { seedNotes } from "../helpers";

// Wspólne dla `visual.spec.ts` i `visual-wypelnione.spec.ts`: zamrożony zegar, wygląd, czekanie na spokój i zrzut.

export const FIXED_NOW = new Date("2026-10-14T12:00:00");
export const T = FIXED_NOW.getTime();

export async function prepare(page: Page, skin: string, theme: "light" | "dark", { seed = true, scheme }: { seed?: boolean; scheme?: "light" | "dark" } = {}) {
  await page.clock.setFixedTime(FIXED_NOW);
  // `seed: false` — pierwsze uruchomienie: bez notatek i bez odhaczonego przewodnika (nowyplan 0.2).
  if (seed) await seedNotes(page, [
    { id: "vis-1", title: "Zakupy", content: "Mleko, chleb, jajka", color: "default", pinned: true, archived: false, labels: ["dom"], createdAt: T, updatedAt: T },
    { id: "vis-2", title: "Budowa", content: "Zamówić beton na poniedziałek", color: "sky", pinned: false, archived: false, labels: [], createdAt: T, updatedAt: T },
    { id: "vis-3", title: "Piwo", content: "Piątek po pracy", color: "peach", pinned: false, archived: false, labels: [], createdAt: T, updatedAt: T },
  ]);
  await page.addInitScript(([s, t, sch]) => {
    localStorage.setItem("kaczy.skin.v1", JSON.stringify(s));
    localStorage.setItem("kaczy-theme", t);
    localStorage.setItem("kaczy.motion.v1", "reduced");
    if (sch) localStorage.setItem("kaczy.skinScheme.v1", JSON.stringify({ [s]: sch }));
  }, [skin, theme, scheme] as const);
  // Zrzut `fullPage` w Chromium na chwilę zmienia okno na 1×1: `useIsMobile` widział wtedy telefon i zamykał
  // pasek boczny, a pod obciążeniem zrzut łapał go zwiniętego (Plan-nowy 1.2). Okno w tych testach jest stałe,
  // więc zapytania mediów zostają przy pierwszym odczycie (motyw i ruch ustawia `emulateMedia` przed `goto`).
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    const frozen = new Map<string, boolean>();
    window.matchMedia = (query: string) => {
      if (!frozen.has(query)) frozen.set(query, real(query).matches);
      const matches = frozen.get(query)!;
      return {
        matches, media: query, onchange: null,
        addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
        dispatchEvent: () => false,
      } as MediaQueryList;
    };
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
}

export async function settle(page: Page) {
  // Start aplikacji przy dwóch workerach bywa dłuższy niż domyślne 5 s.
  await expect(page.locator("main").first()).toBeVisible({ timeout: 20_000 });
  await page.waitForLoadState("networkidle");
  await expect(page.locator(".view-skeleton")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  // Toasty (odznaka „Pierwszy krok”) i pigułka zapisu `.save-status` („Zapisano” pojawia się zależnie od chwili
  // zapisu) nie są częścią widoku — ukryte stylem, bez usuwania węzłów.
  // `.app-title` (kopia tytułu w nagłówku): zrzut `fullPage` na chwilę zmniejsza okno, więc obserwator w `ViewTitle` uznaje
  // raz na jakiś czas, że główka wyjechała, i napis pojawia się losowo.
  // „Pobierz na komputer” jest tylko w przeglądarce na Windows i sprawdza go `desktop-download.spec.ts`.
  await page.addStyleTag({ content: "[data-sonner-toaster],.save-status,[data-testid=desktop-download]{display:none!important}.app-title{visibility:hidden!important}" });
  // Krój stylu dociągany przy pierwszym malowaniu (Barlow, Fraunces…) — zrzut dopiero po wczytaniu fontów.
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/**
 * Ile pikseli może się różnić. Playwright bierze mniejszy z dwóch limitów, więc na zrzutach stron rządzi liczba
 * bezwzględna: 1% to 12 960 px przy 1440×900 i ok. 3300 px na telefonie, a podmieniony napis mieści się w tym bez śladu.
 * Pomiar na wzorcach (2026-12-24, komparator Playwrighta): zniknięcie jednego słowa 12–16 px to 69–154 px, podmiana
 * słowa na inne 111–221 px. Wzorce wygenerowane ponownie bez widocznej zmiany różniły się o 0–7 px (53 pary z historii).
 * Samej cyfry (9–15 px) limit nie łapie.
 */
export const DIFF_LIMIT = { maxDiffPixels: 50, maxDiffPixelRatio: 0.01 } as const;

/** Numer wersji na wzorcach. Prawdziwy zmienia się przy każdym wydaniu i psułby wszystkie zrzuty z paskiem bocznym. */
const SHOT_VERSION = "2026.12.10";

export async function shoot(page: Page, name: string) {
  await page.evaluate((version) => {
    for (const button of document.querySelectorAll("button")) {
      if (!button.textContent?.includes("O aplikacji · wersja")) continue;
      for (const node of button.childNodes) if (node.nodeType === Node.TEXT_NODE && /^\d{4}\.\d\d\.\d\d/.test(node.nodeValue ?? "")) node.nodeValue = version;
    }
  }, SHOT_VERSION);
  await expect(page).toHaveScreenshot(name, {
    fullPage: true,
    animations: "disabled",
    // Kanwa Matrixa (deszcz znaków) i inne płótna animują się mimo ograniczonego ruchu — maskowane.
    // Podkład planu (P2) rysuje się deterministycznie z obrazu — zostaje w zrzucie.
    mask: [page.locator("[data-visual-mask], canvas:not([data-testid='plan-background'])")],
    ...DIFF_LIMIT,
  });
}

/** PNG „planu” w stylu zrzutu z DWG FastView: czarne tło, białe ściany, rura w kolorze, opisy. */
export async function planPng(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1600; c.height = 900;
    const x = c.getContext("2d")!;
    x.fillStyle = "#000"; x.fillRect(0, 0, 1600, 900);
    x.strokeStyle = "#e0e0e0"; x.lineWidth = 10; x.strokeRect(100, 80, 1400, 740);
    x.beginPath(); x.moveTo(700, 80); x.lineTo(700, 820); x.stroke();
    x.strokeStyle = "#2196f3"; x.lineWidth = 5;
    x.beginPath(); x.moveTo(150, 760); x.lineTo(650, 760); x.lineTo(650, 250); x.lineTo(1200, 250); x.stroke();
    x.fillStyle = "#fff"; x.font = "28px sans-serif"; x.fillText("Ø16 ZW", 300, 745); x.fillText("Salon", 300, 400);
    return c.toDataURL("image/png").split(",")[1];
  });
  return Buffer.from(b64, "base64");
}

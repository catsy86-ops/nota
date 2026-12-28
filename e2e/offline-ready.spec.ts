import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { openHandover } from "./helpers";

// 2.7 „Gotowe do pracy bez zasięgu”: stan liczy prawdziwy service worker z builda, a „gotowe” musi znaczyć, że bez sieci
// otworzą się Plany i powstanie PDF. Puszczać bez `PW_NO_SW`.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    // Bez nazwy firmy pierwszy dokument pyta „Od kogo jest ten dokument?”.
    localStorage.setItem("kaczy.study.companyName.v1", JSON.stringify("Instalacje Kowalski"));
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [{ id: "a", at: Date.now() - 3600_000, kind: "ok", topic: null, text: "Próba szczelności pionu", site: "Lipowa 5", checked: [], images: [], level: 1.2 }],
    }));
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
});

const line = (page: Page) => page.getByTestId("site-home-data");
const openAbout = async (page: Page) => {
  await page.getByRole("group", { name: "Szybkie akcje" }).getByRole("button", { name: "O aplikacji" }).click();
  return page.getByTestId("about-offline");
};

test("pierwsza wizyta w Pracy: „gotowe”, a potem bez sieci otwierają się Plany i powstaje PDF @smoke", async ({ page, context }) => {
  await page.goto("/praca");
  // Ukryta zakładka nie uruchamia efektów, więc sprawdzanie zaczyna się dopiero na widocznej Budowie.
  await page.getByRole("tab", { name: "Budowa", exact: true }).click();
  await expect(line(page)).toContainText("bez zasięgu: gotowe", { timeout: 40_000 });
  // Tylko pamięć, którą liczy „gotowe”: te same pliki odkłada też pobieranie w tle.
  await page.evaluate(() => Promise.all(["static-assets", "pdf-fonts"].map((n) => caches.delete(n))));
  await context.setOffline(true);
  try {
    await page.goto("/plany");
    await expect(page.getByTestId("plans-list").getByText("Nie masz jeszcze analiz")).toBeVisible();
    await page.getByRole("tab", { name: "Dziennik" }).click();
    await page.getByTestId("study-journal").getByRole("button", { name: "Lipowa 5: karta budowy" }).click();
    const download = page.waitForEvent("download", { timeout: 30_000 });
    await (await openHandover(page.getByTestId("site-card"))).getByRole("button", { name: "Wyślij PDF" }).click();
    expect((await download).suggestedFilename()).toBe("Protokol odbioru - Lipowa 5.pdf");
  } finally {
    await context.setOffline(false);
  }
});

test("„O aplikacji”: brak pliku widać, a przycisk go dociąga", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  const removed = await page.evaluate(async () => {
    const name = (await caches.keys()).find((n) => n.startsWith("workbox-precache"))!;
    const cache = await caches.open(name);
    const file = (await cache.keys()).find((r) => /\/assets\/SettingsDialog-/.test(r.url))!;
    await cache.delete(file);
    return file.url;
  });
  await context.setOffline(true);
  const state = await openAbout(page);
  await expect(state).toHaveText("Brakuje części plików. Połącz się z internetem i pobierz je.");
  // Bez sieci przycisk nie udaje, że się udało.
  await page.getByTestId("about-offline-fill").click();
  await expect(page.getByTestId("about-offline-fill")).toBeEnabled();
  await expect(state).toHaveAttribute("data-state", "incomplete");

  await context.setOffline(false);
  await page.getByTestId("about-offline-fill").click();
  await expect(state).toContainText("Gotowe do pracy bez zasięgu", { timeout: 30_000 });
  await expect(page.getByTestId("about-offline-fill")).toHaveCount(0);
  expect(await page.evaluate(async (u) => !!(await caches.match(u)), removed)).toBe(true);
  const axe = await new AxeBuilder({ page }).include('[data-testid="about-dialog"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});

test("po przerwanej instalacji „Pobierz brakujące” zaczyna ją od nowa", async ({ page }) => {
  // Pierwsza instalacja pada w połowie: przeglądarka wyrzuca workera razem z rejestracją. Następne idą normalnie.
  await page.addInitScript(() => {
    const sw = navigator.serviceWorker;
    const register = sw.register.bind(sw);
    let first = true;
    sw.register = async (...args) => {
      const reg = await register(...args);
      if (first) { first = false; await reg.unregister(); }
      return reg;
    };
  });
  await page.goto("/");
  const state = await openAbout(page);
  await expect(state).toHaveAttribute("data-state", "incomplete", { timeout: 20_000 });
  await page.getByTestId("about-offline-fill").click();
  // Bez Pracy worker instaluje same pliki aplikacji, a PDF-y i Plany czekają na przycisk.
  await expect(state).toHaveAttribute("data-state", "no-work", { timeout: 30_000 });
  await page.getByTestId("about-offline-fill").click();
  await expect(state).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
});

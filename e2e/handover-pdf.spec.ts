import { test, expect } from "@playwright/test";
import { openHandover } from "./helpers";

// P2.5: protokół odbioru jako plik PDF (nazwa firmy z Ustawień, nazwa pliku z budowy, rozmiar > 0).
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 9, 14, 12, 0).getTime());
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    localStorage.setItem("kaczy.study.companyName.v1", JSON.stringify("Instalacje Kowalski"));
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [
        { id: "a", at: Date.now() - 3600_000, kind: "ok", topic: null, text: "Próba szczelności pionu", site: "Lipowa 5", checked: [], images: [], level: 1.2 },
        { id: "p", at: Date.now() - 1800_000, kind: "problem", topic: null, text: "Nieszczelna rewizja", site: "Lipowa 5", checked: [], images: [] },
      ],
    }));
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
});

test("PDF protokołu: pobiera plik nazwany od budowy i z rozmiarem dokumentu", async ({ page }) => {
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await page.getByTestId("study-journal").getByRole("button", { name: "Lipowa 5: karta budowy" }).click();
  const card = page.getByTestId("site-card");
  const download = page.waitForEvent("download", { timeout: 30000 });
  await (await openHandover(card)).getByRole("button", { name: "Wyślij PDF" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("Protokol odbioru - Lipowa 5.pdf");
  const path = await file.path();
  const fs = await import("node:fs");
  const bytes = fs.readFileSync(path!);
  expect(bytes.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  expect(bytes.length).toBeGreaterThan(2000);
});

test("odcisk protokołu (B4.4): PDF zapisuje odcisk na telefonie, a Ustawienia go potwierdzają i wykrywają zmieniony kod", async ({ page }) => {
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await page.getByTestId("study-journal").getByRole("button", { name: "Lipowa 5: karta budowy" }).click();
  const download = page.waitForEvent("download", { timeout: 30000 });
  await (await openHandover(page.getByTestId("site-card"))).getByRole("button", { name: "Wyślij PDF" }).click();
  await download;

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("kaczy.study.fingerprints.v1") ?? "[]"));
  expect(stored).toHaveLength(1);
  expect(stored[0]).toMatchObject({ site: "Lipowa 5", kind: "protokół odbioru" });
  expect(stored[0].hash).toMatch(/^[0-9a-f]{64}$/);
  // Kod jak w stopce PDF: 24 znaki hex wielkimi literami, po 4.
  const code = stored[0].hash.slice(0, 24).toUpperCase().replace(/(.{4})(?=.)/g, "$1-");

  await page.goto("/?settings=praca");
  await page.getByRole("button", { name: "Pokaż: kod ze stopki PDF" }).click();
  const input = page.locator("#fingerprint-check");
  const result = page.getByTestId("fingerprint-result");
  await input.fill(code.toLowerCase());
  await expect(result).toContainText("Zgadza się: protokół odbioru „Lipowa 5”");
  await input.fill(code.slice(0, 20) + "0000");
  await expect(result).toContainText("Brak takiego odcisku");
  await input.fill("3F2A-91C0");
  await expect(result).toContainText("co najmniej 12 znaków");
});

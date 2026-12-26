import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { skipCompanyQuestion } from "./helpers";

// P3.1 / P3.2 Protokół próby szczelności z wpisu z próbą: instalacja, podpis, PDF; gaz tylko jako formularz.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 2, 12, 0).getTime());
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [{
        id: "t", at: new Date(2026, 11, 2, 9, 0).getTime(), kind: "ok", topic: null, text: "Próba pionu", site: "Lipowa 5", checked: [], images: [],
        test: { medium: "water", bar: 9, minutes: 30, drop: 0, ok: true, readings: [{ at: 0, bar: 9 }, { at: 1800, bar: 9 }] },
      }],
    }));
  });
  await page.setViewportSize({ width: 1280, height: 1000 });
});

test("protokół próby: instalacja, gaz bez wyniku, podpis i plik PDF", async ({ page }) => {
  await skipCompanyQuestion(page);
  await page.goto("/praca");
  const entry = page.locator("[data-journal-entry]");
  await entry.getByRole("button", { name: "Opcje wpisu" }).click();
  await page.getByRole("menuitem", { name: "Protokół próby" }).click();

  const dialog = page.getByTestId("test-protocol");
  await expect(dialog.getByRole("button", { name: "Woda" })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Gaz" }).click();
  await expect(dialog.getByTestId("test-protocol-gas")).toContainText("nie ocenia próby instalacji gazowej");
  await dialog.getByRole("button", { name: "C.o." }).click();
  await expect(dialog.getByTestId("test-protocol-gas")).toHaveCount(0);
  await dialog.getByLabel(/Podpisuje/).fill("Anna Nowak");
  // PR4: manometr z aparatu trafia do wpisu i od razu jest wybrany.
  await dialog.getByTestId("test-protocol-camera").setInputFiles({ name: "m.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64") });
  await expect(dialog.getByRole("group", { name: "Zdjęcie manometru" }).locator("[aria-pressed='true']")).toHaveCount(1);

  const axe = await new AxeBuilder({ page }).include("[data-testid=test-protocol]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  const download = page.waitForEvent("download", { timeout: 30000 });
  await dialog.getByTestId("test-protocol-pdf").click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("Protokol proby - Lipowa 5.pdf");
  const fs = await import("node:fs");
  expect(fs.readFileSync((await file.path())!).subarray(0, 5).toString("ascii")).toBe("%PDF-");
  await expect(dialog).toHaveCount(0);

  // Zapisane we wpisie: ponowne otwarcie pamięta instalację.
  await entry.getByRole("button", { name: "Opcje wpisu" }).click();
  await page.getByRole("menuitem", { name: "Protokół próby" }).click();
  await expect(page.getByTestId("test-protocol").getByRole("button", { name: "C.o." })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("test-protocol").getByLabel(/Podpisuje/)).toHaveValue("Anna Nowak");
});

import { test, expect } from "@playwright/test";
import { expectNoSideways, expectNoSidewaysIn, expectWholeValue } from "./helpers";

// Czas trwania terminu na telefonie 360 px: okno „Nowy termin” z „Do godziny…” i blok na osi dnia.

// Pola godzin mierzone tak, jak widzi je telefon po polsku (24 h). Sam `locale` nie zmienia formatu pól przeglądarki,
// robi to dopiero `--lang`.
test.use({
  viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true,
  locale: "pl-PL", launchOptions: { args: ["--lang=pl-PL"] },
});

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-10-14T09:00:00"));
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
});

test("„Do godziny…”: pole końca całe, nic w bok, blok na osi dnia ma długość terminu", async ({ page }, testInfo) => {
  await page.goto("/kalendarz");
  await page.getByRole("button", { name: "Dodaj termin" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Treść nowej notatki z terminem").fill("bardzo długi tytuł terminu, który nie mieści się w jednym wierszu");
  await dialog.getByLabel("Godzina przypomnienia").fill("10:00");
  await dialog.getByLabel("Trwa", { exact: true }).selectOption({ label: "Do godziny…" });
  const end = dialog.getByLabel("Godzina końca");
  await end.fill("13:00");
  await expect(dialog).toContainText("3 h");
  await expectWholeValue(end);
  await expectWholeValue(dialog.getByLabel("Godzina przypomnienia"));
  await expectNoSidewaysIn(dialog);
  await dialog.screenshot({ path: testInfo.outputPath("nowy-termin-360.png") });
  await dialog.getByRole("button", { name: /Utwórz notatkę z terminem/ }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("radio", { name: "Oś godzin" }).or(page.getByRole("button", { name: "Oś godzin" })).first().click();
  const axis = page.getByRole("list", { name: "Oś godzin dnia" });
  // Bloki leżą w osobnej liście nad godzinami, nie w wierszach osi.
  await expect(axis).toBeVisible();
  const block = page.getByRole("list", { name: "Terminy z godziną" }).getByRole("button", { name: /^Edytuj termin: 10:00–13:00 bardzo długi/ });
  await expect(block).toBeVisible();
  // Na osi dnia godzina to 64 px.
  await expect.poll(async () => Math.round((await block.boundingBox())?.height ?? 0)).toBe(192);
  await expectNoSideways(page);
  await page.screenshot({ path: testInfo.outputPath("os-dnia-360.png") });
});

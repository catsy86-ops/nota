import { test, expect } from "@playwright/test";

// Szybkie zestawy (plan motywów 1.3): przytrzymanie przełącznika jasności otwiera okienko zestawów;
// zwykłe stuknięcie dalej przełącza jasność.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
});

test("telefon: przytrzymanie „Tryb ciemny” w Więcej → zestaw Noc, Cofnij @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // 100 %: przy domyślnych 112,5 % na dotyku (DW-6) WebKit z Playwrighta na Windows zawiesza się w odsłonięciu motywu
  // (View Transition) nad otwartym „Więcej” — styl już zmieniony, strona przestaje odpowiadać. Do sprawdzenia na
  // prawdziwym iPhonie (plan wyglądu 2026-12-13, Faza 8); inne testy motywu na iphone-14 przy 112,5 % przechodzą.
  await page.addInitScript(() => localStorage.setItem("kaczy.textSize.v1", "1"));
  await page.goto("/");
  await page.getByRole("button", { name: /^Więcej(: .+)?$/ }).click();
  const tile = page.getByRole("button", { name: "Tryb ciemny" });
  await tile.hover(); // przewija arkusz do kafelka i stawia kursor na nim
  await page.mouse.down();
  await page.waitForTimeout(700); // czas: długie przytrzymanie kafelka otwiera zestawy
  await page.mouse.up();
  const dialog = page.getByTestId("quick-presets");
  await expect(dialog).toBeVisible();
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
  await dialog.getByRole("button", { name: /^Noc/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-skin", "zorza");
  await page.getByRole("button", { name: "Cofnij" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-skin", "zeszyt");
});

test("komputer: prawy przycisk na przełączniku jasności otwiera zestawy, klik dalej przełącza", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Tryb ciemny" }).first();
  await toggle.click({ button: "right" });
  const dialog = page.getByTestId("quick-presets");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: /^Budowa/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-skin", "odblask");
  await page.getByRole("button", { name: "Cofnij" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-skin", "zeszyt");
  await toggle.click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
});

test("„Zapisz bieżący wygląd” zapisuje do wolnego miejsca, przy pełnych pyta, które zastąpić; Cofnij", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Tryb ciemny" }).first();
  const dialog = page.getByTestId("quick-presets");
  const save = dialog.getByRole("button", { name: "Zapisz bieżący wygląd" });

  await toggle.click({ button: "right" });
  for (const n of [1, 2, 3]) {
    await save.click();
    await expect(dialog.getByRole("button", { name: new RegExp(`^Mój ${n}`) })).toBeVisible();
  }
  // Trzy dymki leżą na sobie — „Cofnij” z przedniego (ostatni zapis, Mój 3).
  await page.locator('[data-sonner-toast][data-front="true"]').getByRole("button", { name: "Cofnij" }).click();
  await expect(dialog.getByRole("button", { name: /^Mój 3/ })).toHaveCount(0);

  await save.click(); // znów Mój 3
  await save.click(); // wszystkie zajęte — wybór miejsca
  const replace = dialog.getByRole("group", { name: /Trzy miejsca są zajęte/ });
  await expect(replace).toBeVisible();
  await replace.getByRole("button", { name: "Mój 2" }).click();
  await expect(replace).toHaveCount(0);
  await expect(page.getByText("Zapisano wygląd jako Mój 2").last()).toBeVisible(); // drugi taki dymek — wcześniej był pierwszy zapis Mój 2
});

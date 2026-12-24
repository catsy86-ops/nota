import { test, expect } from "@playwright/test";
import { seedNotes } from "./helpers";

// T3: akcje zbiorcze i filtr w Terminach. Stała chwila: poniedziałek 5.10.2026, 12:00.
const at = (d: number, h: number) => new Date(2026, 9, d, h).getTime();
const base = { content: "", color: "default", pinned: false, archived: false, labels: [] as string[], createdAt: 1, updatedAt: 1 };

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 9, 5, 12, 0));
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    // Zaznaczanie wielu terminów jest w kaflach, a domyślna jest lista (2.6).
    localStorage.setItem("kaczy.remindersLayout.v1", JSON.stringify("tiles"));
  });
  await seedNotes(page, [
    { ...base, id: "a", title: "Rachunek", reminder: at(5, 9), labels: ["dom"] },
    { ...base, id: "b", title: "Leki", reminder: at(5, 8), reminderRepeat: "daily" },
    { ...base, id: "c", title: "Dentysta", reminder: at(8, 10) },
  ]);
  await page.goto("/przypomnienia");
});

test("zaznaczone terminy: „Gotowe” jednym ruchem i jedno „Cofnij”", async ({ page }) => {
  for (const name of ["Rachunek", "Leki"]) {
    const tile = page.getByRole("article", { name });
    await tile.hover();
    await tile.getByRole("button", { name: "Zaznacz notatkę" }).click();
  }
  await page.getByRole("button", { name: "Terminy zaznaczonych" }).click();
  await page.getByRole("menuitem", { name: "Gotowe" }).click();
  await expect(page.getByText("Odhaczono 2 terminy")).toBeVisible();
  // Jednorazowy znika z Terminów, a codzienny czeka na jutro.
  await expect(page.getByRole("article", { name: "Rachunek" })).toHaveCount(0);
  await expect(page.getByRole("article", { name: "Leki" })).toHaveCount(1);
  // Skrót zamiast przycisku: dymek zaległego terminu potrafi stanąć przed „Cofnij”.
  await page.keyboard.press("Control+z");
  await expect(page.getByRole("article", { name: "Rachunek" })).toHaveCount(1);
});

test("filtr: rodzaj i etykieta zawężają listę, a „Zaznacz wszystko” obejmuje tylko widoczne", async ({ page }) => {
  await page.getByRole("button", { name: "Filtr terminów: wszystkie" }).click();
  await page.getByRole("menuitemradio", { name: "Powtarzane" }).click();
  await expect(page.getByRole("article")).toHaveCount(1);
  const leki = page.getByRole("article", { name: "Leki" });
  await leki.hover();
  await leki.getByRole("button", { name: "Zaznacz notatkę" }).click();
  await expect(page.getByRole("button", { name: /\(1\)/ })).toBeVisible();

  await page.getByRole("button", { name: "Filtr terminów: Powtarzane" }).click();
  await page.getByRole("menuitemradio", { name: "#dom" }).click();
  await expect(page.getByText("Żaden termin nie pasuje do filtra.")).toBeVisible();
  // Zmiana filtra czyści zaznaczenie.
  await expect(page.getByRole("button", { name: "Wyczyść zaznaczenie" })).toHaveCount(0);
  await page.getByRole("button", { name: "Pokaż wszystkie" }).click();
  await expect(page.getByRole("article")).toHaveCount(3);
});

test("telefon 390 px: filtr i układ mieszczą się bez przewijania w bok", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: "Filtr terminów: wszystkie" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test("„Zrobione”: odhaczony termin trafia do historii, a „Cofnij” go z niej zdejmuje (T4)", async ({ page }) => {
  const done = page.getByTestId("reminders-done");
  await expect(done).toHaveCount(0);
  await page.getByRole("article", { name: "Rachunek" }).getByRole("button", { name: "Gotowe" }).click();
  await done.getByRole("button", { name: "Zrobione (1)" }).click();
  await expect(done.getByRole("listitem")).toContainText("Rachunek");
  await page.reload();
  await expect(done.getByRole("button", { name: "Zrobione (1)" })).toBeVisible();
  await page.getByRole("article", { name: "Leki" }).getByRole("button", { name: "Gotowe" }).click();
  await expect(done.getByRole("button", { name: "Zrobione (2)" })).toBeVisible();
  await page.getByRole("button", { name: "Cofnij" }).click();
  await expect(done.getByRole("button", { name: "Zrobione (1)" })).toBeVisible();
});

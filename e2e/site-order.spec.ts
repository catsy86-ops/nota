import { test, expect, type Page } from "@playwright/test";
import { inCard } from "./helpers";

// „Do zamówienia” w karcie budowy: kształtki od ostatniego zamówienia, kopia listy, zaznaczenie zamówienia.

async function reloadWhenSaved(page: Page) {
  await expect(page.getByText("Zapisano", { exact: true })).toBeVisible();
  await page.reload();
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 9, 14, 12, 0).getTime());
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    const w = window as unknown as Record<string, unknown>;
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t: string) => { w.__copied = t; } } });
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const entry = (id: string, h: number, site: string, fittings: { name: string; qty: number }[]) => ({
      id, at: new Date(2026, 9, 13, h).getTime(), kind: "ok", topic: null, text: "Montaż", site, checked: [], images: [], fittings,
    });
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      site: "Lipowa 5",
      journal: [
        entry("a", 8, "Lipowa 5", [{ name: "Kolano 16", qty: 3 }, { name: "Trójnik 16", qty: 1 }]),
        entry("b", 9, "Lipowa 5", [{ name: "kolano 16", qty: 2 }]),
        entry("obca", 10, "Polna 2", [{ name: "Kolano 16", qty: 9 }]),
      ],
    }));
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
});

test("do zamówienia: suma budowy, kopia listy, oznaczenie zamówienia zeruje listę i zostaje po przeładowaniu", async ({ page }) => {
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  const journal = page.getByTestId("study-journal");
  await journal.getByRole("button", { name: "Lipowa 5: karta budowy" }).click();

  const card = page.getByTestId("site-card");
  const order = (await inCard(card, "site-order"));
  const rows = order.getByTestId("site-order-items").locator("li");
  // Sumy bez wielkości liter; wpis „Polna 2” nie wchodzi.
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("Kolano 16");
  await expect(rows.nth(0)).toContainText("5 szt.");
  await expect(rows.nth(1)).toContainText("Trójnik 16");
  await expect(rows.nth(1)).toContainText("1 szt.");

  await order.getByRole("button", { name: "Kopiuj listę" }).click();
  const copied = await page.evaluate(() => (window as unknown as { __copied: string }).__copied);
  expect(copied).toContain("Zamówienie kształtek — Lipowa 5");
  expect(copied).toContain("- Kolano 16: 5 szt.\n- Trójnik 16: 1 szt.");

  await order.getByRole("button", { name: "Oznacz jako zamówione" }).click();
  await expect(order.getByText(/^Nic do zamówienia/)).toBeVisible();
  await expect(order.getByRole("button", { name: "Kopiuj listę" })).toHaveCount(0);
  await expect(order.getByRole("button", { name: "Oznacz jako zamówione" })).toHaveCount(0);

  await reloadWhenSaved(page);
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await page.getByTestId("study-journal").getByRole("button", { name: "Lipowa 5: karta budowy" }).click();
  await expect((await inCard(page, "site-order")).getByText(/^Nic do zamówienia od ostatniego zamówienia/)).toBeVisible();
});

test("raport z karty budowy: sekcja „Do zamówienia” na ekranie i w kopiowanym tekście", async ({ page }) => {
  // Sekcja jest dopiero po pierwszym oznaczonym zamówieniu: wcześniej nie wiadomo, co jest już kupione.
  await page.addInitScript(() => {
    const s = JSON.parse(localStorage.getItem("kaczy.study.v1") ?? "null");
    if (!s) return;
    // Zapisane po zamówieniu, które test oznacza niżej (zegar stoi na 14.10), więc zostają na liście.
    for (const e of s.journal) e.added = new Date(2026, 9, 14, 13).getTime();
    localStorage.setItem("kaczy.study.v1", JSON.stringify(s));
  });
  await page.goto("/praca");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await page.getByTestId("study-journal").getByRole("button", { name: "Lipowa 5: karta budowy" }).click();
  const card = page.getByTestId("site-card");
  await (await inCard(card, "site-order")).getByRole("button", { name: "Oznacz jako zamówione" }).click();
  await card.getByRole("button", { name: "Raport", exact: true }).click();

  const dialog = page.getByTestId("journal-report");
  const toOrder = dialog.locator("[data-report-to-order]");
  await expect(toOrder.getByRole("row", { name: /Kolano 16/ })).toContainText("5 szt.");
  await expect(toOrder.getByRole("row", { name: /Trójnik 16/ })).toContainText("1 szt.");

  await dialog.getByRole("button", { name: "Więcej" }).click();
  await page.getByRole("menuitem", { name: "Kopiuj tekst" }).click();
  const copied = await page.evaluate(() => (window as unknown as { __copied: string }).__copied);
  expect(copied).toContain("## Do zamówienia\n- Kolano 16: 5 szt.\n- Trójnik 16: 1 szt.");
});

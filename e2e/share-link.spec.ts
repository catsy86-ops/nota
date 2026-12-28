import { test, expect, type Page } from "@playwright/test";

// Link do notatki: treść jest po `#`, więc nie wychodzi do serwera. Stare linki `?share=` nadal działają.
const param = (title: string) => encodeURIComponent(Buffer.from(encodeURIComponent(JSON.stringify({ t: title, c: "Treść z linku" }))).toString("base64"));
const question = (page: Page, title: string) => page.locator("[data-sonner-toast]").filter({ hasText: "Dodać udostępnioną notatkę?" }).filter({ hasText: title });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
});

test("link z `#share=` pyta o notatkę, czyści adres i nie wysyła treści do serwera", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", (r) => sent.push(r.url()));
  await page.goto(`/#share=${param("Zimny start")}`);
  await expect(question(page, "Zimny start")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  expect(sent.filter((u) => new URL(u).search.includes("share"))).toEqual([]);
  await question(page, "Zimny start").getByRole("button", { name: "Dodaj" }).click();
  await expect(page.getByText("Treść z linku").first()).toBeVisible();
});

test("link otwarty w działającej karcie i stary link `?share=`", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button").first()).toBeVisible();
  await page.evaluate((p) => { location.hash = `share=${p}`; }, param("Otwarta karta"));
  await expect(question(page, "Otwarta karta")).toBeVisible();
  await page.goto(`/?share=${param("Stary link")}`);
  await expect(question(page, "Stary link")).toBeVisible();
  expect(new URL(page.url()).search).toBe("");
});

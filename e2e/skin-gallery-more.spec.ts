import { test, expect } from "@playwright/test";

// Galeria stylów (plan motywów 2026-10-30, 3.5): obecny styl i kilka propozycji od razu, reszta pod
// „Wszystkie style” (U3.3).

test.use({ viewport: { width: 1280, height: 800 } });

async function openGallery(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "Ustawienia" }).first().click();
  await page.getByRole("tab", { name: "Wygląd" }).click();
}

test("krótka lista stylów, a reszta pod „Wszystkie style” @smoke", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.skin.v1", JSON.stringify("zeszyt"));
  });
  await page.goto("/");
  await openGallery(page);
  const matrix = page.locator('[data-skin-option="matrix"]');
  await expect(page.locator("[data-skin-option]")).toHaveCount(4);
  // Wybór z krótkiej listy nie przestawia miniatur.
  await page.locator('[data-skin-option="plan"]').click();
  await expect(page.locator("[data-skin-option]").first()).toHaveAttribute("data-skin-option", "zeszyt");
  await expect(matrix).toHaveCount(0);
  await page.getByRole("button", { name: /^Wszystkie style/ }).click();
  await expect(page.locator("[data-skin-option]")).toHaveCount(15);
  await expect(matrix).toBeVisible();
});

test("wybrana Matryca widoczna od razu po otwarciu galerii @smoke", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.skin.v1", JSON.stringify("matrix"));
  });
  await page.goto("/");
  await openGallery(page);
  await expect(page.locator('[data-skin-option="matrix"]')).toBeVisible();
});

// Plan 15 stylów (0.5): filtr „Wszystkie / Jasne / Ciemne / Ruchome” nad galerią.
test("filtr galerii: jasne, ciemne i ruchome style; Tab trafia w pierwszą widoczną miniaturę", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.skin.v1", JSON.stringify("zeszyt"));
  });
  await page.goto("/");
  await openGallery(page);
  await page.getByRole("button", { name: /^Wszystkie style/ }).click();
  const filter = page.getByRole("radiogroup", { name: "Pokaż style" });
  const option = (s: string) => page.locator(`[data-skin-option="${s}"]`);

  await filter.getByRole("radio", { name: "Ciemne" }).click();
  await expect(option("glebia")).toBeVisible();
  await expect(option("witraz")).toBeVisible();
  await expect(option("warstwice")).toHaveCount(0);
  await expect(option("zeszyt")).toHaveCount(0);
  // Wybrany Zeszyt jest schowany — punkt Tab dostaje pierwsza widoczna miniatura.
  await expect(page.locator('[role="radiogroup"][aria-label="Styl aplikacji"] [tabindex="0"]')).toHaveCount(1);

  await filter.getByRole("radio", { name: "Ruchome" }).click();
  for (const s of ["zorza", "wisnia", "glebia", "witraz"]) await expect(option(s)).toBeVisible();
  await expect(option("kafle")).toHaveCount(0);

  await filter.getByRole("radio", { name: "Jasne" }).click();
  for (const s of ["zeszyt", "warstwice", "akwarela", "wisnia"]) await expect(option(s)).toBeVisible();
  await option("akwarela").click();
  await expect(page.locator("html")).toHaveAttribute("data-skin", "akwarela");
});

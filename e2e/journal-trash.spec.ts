import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { reloadWhenSaved } from "./helpers";

// Kosz wpisów z budowy (30 dni): usunięty wpis znika z Dziennika, czeka w „Narzędziach”, wraca przez „Przywróć”
// także po odświeżeniu strony, a trwałe usunięcie pyta o potwierdzenie.
// Dotyk, nie mysz: kursor stojący nad dymkiem wstrzymuje jego zniknięcie, a dymek leży nad wpisem.
test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

test("usunięty wpis: kosz, przywrócenie po odświeżeniu, trwałe usunięcie @mobile", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.tab.v1", "journal");
    localStorage.setItem("kaczy.study.workSetupDone.v1", "true");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const e = (id: string, min: number, text: string) => ({ id, at: Date.now() - min * 60_000, kind: "ok", topic: null, text, site: "Lipowa 5", checked: [], images: [] });
    localStorage.setItem("kaczy.study.v1", JSON.stringify({ site: "Lipowa 5", journal: [e("a", 10, "Pion w łazience"), e("b", 20, "Podejście pod umywalkę")] }));
  });
  await page.goto("/praca");
  const entries = page.locator("[data-journal-entry]");
  await expect(entries).toHaveCount(2);

  // Pusty kosz nie zajmuje miejsca w „Narzędziach”.
  await page.getByTestId("journal-tools-open").tap();
  await expect(page.getByTestId("journal-tools")).toBeVisible();
  await expect(page.getByTestId("journal-trash-open")).toHaveCount(0);
  await page.keyboard.press("Escape");

  await entries.filter({ hasText: "Pion w łazience" }).getByRole("button", { name: "Opcje wpisu" }).tap();
  await page.getByRole("menuitem", { name: "Usuń wpis" }).tap();
  await expect(entries).toHaveCount(1);
  await expect(page.getByText("Przywrócisz go przez 30 dni")).toBeVisible();

  await reloadWhenSaved(page);
  await expect(entries).toHaveCount(1);
  await page.getByTestId("journal-tools-open").tap();
  await page.getByTestId("journal-trash-open").tap();
  const trash = page.getByTestId("journal-trash");
  await expect(trash.getByRole("listitem")).toHaveCount(1);
  await expect(trash).toContainText("zniknie za 30 dni");
  for (const name of ["Przywróć: Pion w łazience", "Usuń trwale: Pion w łazience", "Opróżnij kosz"]) {
    const box = await trash.getByRole("button", { name }).boundingBox();
    expect(Math.min(box!.width, box!.height), name).toBeGreaterThanOrEqual(44);
  }
  const axe = await new AxeBuilder({ page }).include("[data-testid=journal-trash]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);

  await trash.getByRole("button", { name: "Przywróć: Pion w łazience" }).tap();
  await expect(trash.getByTestId("journal-trash-empty")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trash).toHaveCount(0);
  await expect(entries).toHaveCount(2);

  await entries.filter({ hasText: "Pion w łazience" }).getByRole("button", { name: "Opcje wpisu" }).tap();
  await page.getByRole("menuitem", { name: "Usuń wpis" }).tap();
  await page.getByTestId("journal-tools-open").tap();
  await page.getByTestId("journal-trash-open").tap();
  await trash.getByRole("button", { name: "Usuń trwale: Pion w łazience" }).tap();
  await page.getByRole("alertdialog").getByRole("button", { name: "Usuń trwale" }).tap();
  await expect(trash.getByTestId("journal-trash-empty")).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(trash).toHaveCount(0);

  await reloadWhenSaved(page);
  await expect(entries).toHaveCount(1);
  await expect(entries).toContainText("Podejście pod umywalkę");
});

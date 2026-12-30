import { writeFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { seedNotes } from "./helpers";

// D2 (przegląd 2026-12-29): notatka zwykła w kopii, a dziś prywatna, zostaje zaszyfrowana.
const note = (id: string, over: object = {}) => ({
  id, title: "", content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null, labels: [],
  reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 1, updatedAt: 1, ...over,
});

for (const scheme of ["light", "dark"] as const) {
  test(`przywracanie kopii nie odsłania notatki prywatnej (${scheme})`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 390, height: 844 });
    await seedNotes(page, [note("tajna", { locked: true, vault: "v1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBBBB" })]);
    await page.goto("/");
    const file = info.outputPath("kopia.json");
    writeFileSync(file, JSON.stringify({
      version: 1, exportedAt: Date.now(), folders: [], labels: [],
      notes: [note("tajna", { title: "PIN do sejfu", content: "1234" }), note("zwykla", { title: "Zakupy z kopii" })],
    }));
    await page.getByRole("button", { name: /^Więcej(: .+)?$/ }).click();
    await page.getByRole("button", { name: "Ustawienia" }).last().click();
    await page.getByRole("tab", { name: /Kopia i dane/ }).click();
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Przywróć z pliku kopii" }).click()]);
    await chooser.setFiles(file);
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByTestId("restore-private")).toHaveText("1 notatka jest dziś prywatna, a w kopii zwykła. Zostanie w skarbcu w obecnej wersji.");
    expect((await new AxeBuilder({ page }).include("[role=alertdialog]").analyze()).violations).toEqual([]);
    await page.screenshot({ path: info.outputPath("okno.png") });
    await dialog.getByRole("button", { name: "Przywróć kopię" }).click();
    await expect(page.getByText(/Przywrócono kopię — 1 notatka/)).toBeVisible();
    await page.waitForEvent("load");
    await expect(page.getByRole("heading", { name: "Zakupy z kopii" })).toBeVisible();
    await expect(page.getByText("PIN do sejfu")).toHaveCount(0);
  });
}

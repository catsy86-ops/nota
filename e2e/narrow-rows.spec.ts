import { test, expect } from "@playwright/test";

// U2.5 i U2.8: na telefonie 390 px przyciski terminu mieszczą się w jednym rzędzie wąskiego kafla,
// a cztery rodzaje wpisu w Długach stoją 2×2.
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("wąski kafel z zaległym terminem: „Gotowe” i „⋯” w jednym rzędzie, odłożenia w menu", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    const now = Date.now();
    const base = { content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null, labels: [], priority: "none", checklist: [], folderId: null, order: 0, createdAt: now, updatedAt: now, images: [] };
    localStorage.setItem("kaczy-notes-data", JSON.stringify([
      { ...base, id: "a", title: "Kocioł", reminder: now - 3600_000 },
      { ...base, id: "b", title: "Druga", reminder: null },
    ]));
  });
  await page.goto("/");
  const card = page.locator('[data-note-id-wrap="a"]');
  const done = card.getByRole("button", { name: "Gotowe" });
  const more = card.getByRole("button", { name: "Więcej sposobów odłożenia" });
  await expect(done).toBeVisible();
  await expect(card.getByRole("button", { name: "Jutro rano" })).toBeHidden();
  const [a, b] = [await done.boundingBox(), await more.boundingBox()];
  expect(Math.abs(a!.y - b!.y)).toBeLessThan(4);
  await more.click();
  await expect(page.getByRole("menuitem", { name: "Jutro rano (9:00)" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Za godzinę" })).toBeVisible();
});

test("Długi: rodzaje wpisu w dwóch kolumnach, napisy w swoich polach", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/dlugi");
  await page.getByRole("button", { name: /Dodaj pierwszy wpis/ }).click();
  const kinds = page.getByRole("radiogroup", { name: "Rodzaj wpisu" }).getByRole("radio");
  await expect(kinds).toHaveCount(4);
  const m = await kinds.evaluateAll((els) => els.map((e) => ({ y: Math.round(e.getBoundingClientRect().y), over: e.scrollWidth - e.clientWidth })));
  expect(new Set(m.map((k) => k.y)).size).toBe(2);
  expect(Math.max(...m.map((k) => k.over))).toBeLessThanOrEqual(1);
});

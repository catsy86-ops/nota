import { test, expect } from "@playwright/test";
import { addNote } from "./helpers";

// Faza 8: kanwa za flagą „canvasBoard”. Karty, strzałka, przeciąganie z przyciąganiem do kratki, Cofnij, zapis i plik .canvas.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.features.v1", JSON.stringify({ canvasBoard: true }));
  });
});

test("kanwa: notatka i tekst połączone strzałką, przeciąganie, Cofnij, po przeładowaniu i w pliku .canvas", async ({ page }) => {
  await page.goto("/");
  await addNote(page, "Rury PEX", "16 mm, 20 mm");
  await page.goto("/kanwa");
  await page.getByTestId("canvas-view").getByRole("button", { name: "Nowa kanwa" }).click();
  await expect(page.getByRole("tab", { name: "Kanwa 1" })).toHaveAttribute("aria-selected", "true");

  // Tekst: pole otwiera się od razu.
  await page.getByRole("button", { name: "Tekst", exact: true }).click();
  await page.getByLabel("Tekst karty").fill("Zamówić w hurtowni");
  await page.getByTestId("canvas-board").click({ position: { x: 8, y: 8 } });
  await expect(page.getByRole("group", { name: /Tekst Zamówić w hurtowni/ })).toBeVisible();

  // Notatka z wyszukiwania.
  await page.getByRole("button", { name: "Notatka", exact: true }).click();
  await page.getByLabel("Szukaj notatki").fill("PEX");
  await page.getByRole("button", { name: /Rury PEX/ }).click();
  const noteCard = page.getByRole("group", { name: "Notatka Rury PEX" });
  await expect(noteCard).toBeVisible();
  await expect(noteCard).toContainText("16 mm, 20 mm");

  // Strzałka: Połącz → karta źródłowa → karta docelowa.
  await page.getByRole("button", { name: "Połącz" }).click();
  await page.getByRole("group", { name: /Tekst Zamówić/ }).click({ position: { x: 10, y: 10 } });
  await noteCard.click({ position: { x: 10, y: 40 } });
  await expect(page.locator("[data-edge-id]")).toHaveCount(1);

  // K4 planu rozwoju: opis zaznaczonej strzałki z paska narzędzi.
  await page.locator("[data-edge-id]").dispatchEvent("pointerdown");
  await page.getByLabel("Opis strzałki").fill("najpierw to");
  await page.getByLabel("Opis strzałki").press("Enter");
  await expect(page.locator("svg text").filter({ hasText: "najpierw to" })).toHaveCount(1);

  // Przeciąganie: karta ląduje na kratce (wielokrotność 20 px).
  const before = await noteCard.boundingBox();
  await page.mouse.move(before!.x + 30, before!.y + 60);
  await page.mouse.down();
  await page.mouse.move(before!.x + 30 + 97, before!.y + 60 + 43, { steps: 6 });
  await page.mouse.up();
  const style = await noteCard.getAttribute("style");
  const left = Number(/left: (-?\d+)px/.exec(style!)![1]);
  expect(Math.abs(left % 20)).toBe(0);
  const after = await noteCard.boundingBox();
  expect(Math.abs(after!.x - before!.x - 100)).toBeLessThanOrEqual(2);

  await page.getByRole("button", { name: "Cofnij zmianę na kanwie" }).click();
  await expect.poll(async () => (await noteCard.boundingBox())!.x).toBeCloseTo(before!.x, 0);

  await page.reload();
  await expect(page.getByRole("group", { name: "Notatka Rury PEX" })).toBeVisible();
  await expect(page.locator("[data-edge-id]")).toHaveCount(1);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Zapisz .canvas" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("Kanwa 1.canvas");
  const json = JSON.parse(await (await import("node:fs/promises")).readFile((await file.path())!, "utf8"));
  expect(json.nodes.map((n: { type: string }) => n.type).sort()).toEqual(["file", "text"]);
  expect(json.nodes.find((n: { type: string }) => n.type === "file").file).toBe("Rury PEX.md");
  expect(json.edges).toHaveLength(1);
});

test("kanwa: bez flagi nie ma jej w pasku bocznym", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.features.v1", JSON.stringify({ canvasBoard: false })));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Kanwa" }).or(page.getByRole("button", { name: "Kanwa", exact: true }))).toHaveCount(0);
});

test("kanwa: podwójne stuknięcie edytuje tekst, karta linku daje się przesunąć, Ctrl + kółko nie powiększa strony (przegląd)", async ({ page }) => {
  await page.goto("/kanwa");
  await page.getByRole("button", { name: "Nowa kanwa" }).click();
  await page.getByRole("button", { name: "Tekst", exact: true }).click();
  await page.getByLabel("Tekst karty").fill("pierwsza wersja");
  await page.getByTestId("canvas-board").click({ position: { x: 6, y: 6 } });
  const textCard = page.getByRole("group", { name: /Tekst pierwsza wersja/ });
  await textCard.dblclick({ position: { x: 20, y: 20 } });
  await page.getByLabel("Tekst karty").fill("druga wersja");
  await page.getByTestId("canvas-board").click({ position: { x: 6, y: 6 } });
  await expect(page.getByRole("group", { name: /Tekst druga wersja/ })).toBeVisible();

  await page.getByRole("button", { name: "Link", exact: true }).click();
  await page.getByLabel("Adres strony").fill("kan-therm.com/pl");
  await page.getByRole("button", { name: "Dodaj link" }).click();
  const link = page.getByRole("group", { name: /Link https:\/\/kan-therm\.com\/pl/ });
  const b = (await link.boundingBox())!;
  await page.mouse.move(b.x + 40, b.y + b.height - 10);
  await page.mouse.down();
  await page.mouse.move(b.x + 140, b.y + b.height + 30, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await link.boundingBox())!.x).toBeGreaterThan(b.x + 80);
  await expect(page.getByRole("link", { name: "Otwórz stronę kan-therm.com" })).toHaveAttribute("href", "https://kan-therm.com/pl");

  const zoom = page.getByText(/^\d+%$/);
  const before = await zoom.textContent();
  const board = (await page.getByTestId("canvas-board").boundingBox())!;
  await page.mouse.move(board.x + board.width / 2, board.y + board.height / 2);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -300);
  await page.keyboard.up("Control");
  await expect(zoom).not.toHaveText(before!);
  expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBe(1);
});

test("kanwa: przy wyłączonej fladze adres /kanwa mówi, jak ją włączyć (przegląd)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.features.v1", JSON.stringify({ canvasBoard: false })));
  await page.goto("/kanwa");
  await expect(page.getByText("Kanwa jest wyłączona.", { exact: false })).toBeVisible();
  await expect(page.getByTestId("canvas-view")).toHaveCount(0);
});

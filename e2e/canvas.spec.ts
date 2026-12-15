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

test("kanwa: Shift+klik zaznacza kilka kart, przesuwają się razem jednym Cofnij, ramka i usuwanie kilku (K1 planu rozwoju)", async ({ page }) => {
  await page.goto("/kanwa");
  await page.getByTestId("canvas-view").getByRole("button", { name: "Nowa kanwa" }).click();
  const board = page.getByTestId("canvas-board");
  for (const text of ["Pierwsza", "Druga", "Trzecia"]) {
    await page.getByRole("button", { name: "Tekst", exact: true }).click();
    await page.getByLabel("Tekst karty").fill(text);
    await board.click({ position: { x: 8, y: 8 } });
  }
  const a = page.getByRole("group", { name: /Tekst Pierwsza/ });
  const b = page.getByRole("group", { name: /Tekst Druga/ });
  const c = page.getByRole("group", { name: /Tekst Trzecia/ });
  await expect(c).toBeVisible();

  // Klik w A, Shift+klik w B: obie zaznaczone, C nie.
  await a.click({ position: { x: 10, y: 10 } });
  await page.keyboard.down("Shift");
  await b.click({ position: { x: 10, y: 10 } });
  await page.keyboard.up("Shift");
  await expect(a).toHaveClass(/ring-2/);
  await expect(b).toHaveClass(/ring-2/);
  await expect(c).not.toHaveClass(/ring-2/);

  // Przeciągnięcie A przesuwa też B o to samo; C zostaje.
  const [a0, b0, c0] = [await a.boundingBox(), await b.boundingBox(), await c.boundingBox()];
  await page.mouse.move(a0!.x + 20, a0!.y + 20);
  await page.mouse.down();
  await page.mouse.move(a0!.x + 20 + 100, a0!.y + 20 + 60, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => Math.round((await b.boundingBox())!.x - b0!.x)).toBe(Math.round((await a.boundingBox())!.x - a0!.x));
  expect(Math.round((await a.boundingBox())!.x - a0!.x)).toBeGreaterThan(60);
  expect((await c.boundingBox())!.x).toBeCloseTo(c0!.x, 0);

  // Jeden krok Cofnij wraca obie karty.
  await page.getByRole("button", { name: "Cofnij zmianę na kanwie" }).click();
  await expect.poll(async () => Math.round((await a.boundingBox())!.x)).toBe(Math.round(a0!.x));
  await expect.poll(async () => Math.round((await b.boundingBox())!.x)).toBe(Math.round(b0!.x));

  // Ramka (Shift + przeciągnięcie po tle) obejmująca wszystko, potem Delete usuwa trzy karty naraz.
  const box = (await board.boundingBox())!;
  await page.keyboard.down("Shift");
  await page.mouse.move(box.x + 12, box.y + 12); // róg tablicy jest zaokrąglony — punkt (2, 2) leży poza nią
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 12, box.y + box.height - 12, { steps: 6 });
  await expect(page.getByTestId("canvas-box")).toBeVisible();
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await expect(page.getByTestId("canvas-box")).toHaveCount(0);
  await board.focus();
  await page.keyboard.press("Delete");
  await expect(page.locator("[data-node-id]")).toHaveCount(0);
});

test("kanwa: minimapa pokazuje karty, stuknięcie przesuwa widok (K2 planu rozwoju)", async ({ page }) => {
  await page.goto("/kanwa");
  await page.getByTestId("canvas-view").getByRole("button", { name: "Nowa kanwa" }).click();
  await expect(page.getByTestId("canvas-minimap")).toHaveCount(0); // pusta kanwa — bez minimapy
  await page.getByRole("button", { name: "Tekst", exact: true }).click();
  await page.getByLabel("Tekst karty").fill("Karta");
  await page.getByTestId("canvas-board").click({ position: { x: 8, y: 8 } });
  const map = page.getByTestId("canvas-minimap");
  await expect(map).toBeVisible();
  await expect(map.locator("rect")).toHaveCount(2); // karta + ramka widoku

  const layer = page.getByTestId("canvas-board").locator("> div").first();
  const before = await layer.getAttribute("style");
  await map.click({ position: { x: 6, y: 6 } }); // przewija do minimapy (prawy dolny róg tablicy bywa pod krawędzią ekranu)
  await expect.poll(() => layer.getAttribute("style")).not.toBe(before);
});

test("kanwa: „Zapisz PNG” pobiera obraz PNG (K3 planu rozwoju)", async ({ page }) => {
  await page.goto("/kanwa");
  await page.getByTestId("canvas-view").getByRole("button", { name: "Nowa kanwa" }).click();
  await page.getByRole("button", { name: "Zapisz PNG" }).click();
  await expect(page.getByText("Kanwa jest pusta — nie ma czego zapisać.")).toBeVisible();

  await page.getByRole("button", { name: "Tekst", exact: true }).click();
  await page.getByLabel("Tekst karty").fill("Kolejność prac: rury, próba, zakrycie");
  await page.getByTestId("canvas-board").click({ position: { x: 8, y: 8 } });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Zapisz PNG" }).click()]);
  expect(download.suggestedFilename()).toBe("Kanwa 1.png");
  const bytes = await (await import("node:fs/promises")).readFile(await download.path());
  expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(bytes.length).toBeGreaterThan(1000);
});

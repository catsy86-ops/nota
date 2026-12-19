import { test, expect, type Page } from "@playwright/test";
import { askBeforeTrashAndArchive } from "./helpers";
import { editorBody } from "./helpers/editor";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/");
});

async function addNote(page: Page, title: string) {
  await page.getByText("Zapisz notatkę...").click();
  await page.getByPlaceholder("Tytuł").fill(title);
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  // Rozwinięty pasek wygasa z animacją, wciąż z polem „Tytuł” i starym tytułem —
  // bez czekania następne `getByPlaceholder("Tytuł")` trafia czasem na dwa pola.
  await expect(page.getByText("Zapisz notatkę...")).toBeVisible();
}

test("edycja nie ginie, gdy kafel wypada z filtra wyszukiwania", async ({ page }) => {
  const title = `E2E-autosave ${Date.now()}`;
  await addNote(page, title);

  await page.getByText(title).click();
  const body = editorBody(page);
  await body.fill("akapit, którego nikt nie zapisał ręcznie");

  // Wpisanie czegoś w wyszukiwanie odmontowuje kafel bez kliknięcia „Zapisz”.
  // Wcześniej treść przepadała bez słowa.
  const search = page.getByPlaceholder("Szukaj notatek...").first();
  await search.fill("zupełnie-inna-fraza-bez-trafien");
  await expect(page.getByText(title)).toHaveCount(0);

  await search.fill("");
  await expect(page.getByText("akapit, którego nikt nie zapisał ręcznie")).toBeVisible();
});

test("Delete wyrzuca do kosza dokładnie jedną notatkę, gdy inna jest przypięta", async ({ page }) => {
  await askBeforeTrashAndArchive(page);
  const stamp = Date.now();
  const pinnedTitle = `E2E-pin ${stamp}`;
  const plainTitle = `E2E-plain ${stamp}`;

  await addNote(page, pinnedTitle);
  await addNote(page, plainTitle);

  // Przypnij pierwszą — strona renderuje wtedy dwie siatki („Przypięte" i „Inne").
  const pinnedCard = page.locator(`[data-note-id-wrap]`, { hasText: pinnedTitle });
  await pinnedCard.hover();
  await pinnedCard.getByRole("button", { name: "Przypnij" }).click();
  await expect(page.getByText("Przypięte")).toBeVisible();

  // Bez klikania w kafel (to otwiera edytor i przechwytuje klawiaturę):
  // „End" ustawia fokus na ostatniej notatce płaskiej listy, czyli nieprzypiętej.
  await page.keyboard.press("End");
  await page.keyboard.press("Delete");

  // Potwierdzenie dotyczy dokładnie jednej notatki — wcześniej druga siatka
  // kasowała przy tym samym klawiszu swoją własną.
  const confirm = page.getByRole("alertdialog", { name: "Przenieść do kosza?" });
  await expect(confirm).toContainText(plainTitle);
  await expect(confirm).not.toContainText(pinnedTitle);
  await confirm.getByRole("button", { name: "Przenieś do kosza" }).click();

  // Przypięta notatka musi przeżyć.
  await expect(page.getByRole("heading", { name: pinnedTitle })).toBeVisible();
  await expect(page.getByRole("heading", { name: plainTitle })).toHaveCount(0);
});

test("pełnoekranowy edytor zapisuje treść po zamknięciu klawiszem Esc", async ({ page }) => {
  const title = `E2E-full ${Date.now()}`;
  await addNote(page, title);

  await page.getByText(title).click();
  await page.getByRole("button", { name: "Pełny ekran" }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  // Rozwinięcie przenosi szkic, a nie zaczyna od nowa.
  await expect(dialog.getByPlaceholder("Tytuł")).toHaveValue(title);
  await editorBody(dialog).fill("notatka ze spotkania w dużym oknie");

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("notatka ze spotkania w dużym oknie")).toBeVisible();
});

test("długi tytuł w edytorze kafla jest widoczny w całości, Enter przechodzi do treści", async ({ page }) => {
  // Dość długi, żeby zawinąć się także w edycji na dwie kolumny siatki (Faza 7: kolumna ≥ 240 px, kafel ~600 px).
  const title = `E2E-długi tytuł notatki, który nie mieści się w jednej linii kafla nawet wtedy, gdy edycja zajmuje dwie kolumny siatki ${Date.now()}`;
  await addNote(page, title);

  await page.getByText(title).click();
  const field = page.locator("[data-note-id]").getByPlaceholder("Tytuł");
  await expect(field).toHaveValue(title);
  // Zawija się zamiast przewijać: nic nie wystaje poza pole.
  const fits = await field.evaluate((el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1 && el.clientHeight > 30);
  expect(fits).toBe(true);

  await field.press("End");
  await field.press("Enter");
  await expect(field).toHaveValue(title);
  await expect(editorBody(page.locator("[data-note-id]"))).toBeFocused();
});

test("B2.2: wklejony obraz staje w miejscu kursora jako osadzenie, a kafel pokazuje go w treści zamiast w galerii", async ({ page }) => {
  const title = `E2E-obraz-w-tresci ${Date.now()}`;
  await addNote(page, title);
  await page.getByText(title).click();
  const body = editorBody(page);
  await body.fill("Przed\nPo");
  await body.press("Control+Home");
  await body.press("End");
  // 1×1 px PNG ze schowka (zrzut ekranu), wklejony na końcu pierwszej linii.
  await body.evaluate((el) => {
    const b64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], "kropka.png", { type: "image/png" }));
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  const card = page.locator("[data-note-id]").filter({ hasText: title });
  if (await body.evaluate((el) => el instanceof HTMLTextAreaElement)) {
    // Zwykłe pole: osadzenie tekstem w osobnej linii, a obraz w galerii edycji (z przyciskiem „Usuń obrazek”).
    await expect(body).toHaveValue(/^Przed\n!\[\[_zalaczniki\/[0-9a-f]{64}\.png\]\]\nPo$/);
    await expect(card.getByRole("button", { name: "Usuń obrazek" })).toHaveCount(1);
  } else {
    // CodeMirror: obraz w miejscu linii, galeria edycji pusta.
    await expect(page.locator('.cm-lp-image-embed img[src^="blob:"]')).toHaveCount(1);
    await expect(card.getByRole("button", { name: "Usuń obrazek" })).toHaveCount(0);
  }
  await card.getByRole("button", { name: "Zapisz", exact: true }).click();

  // Po zapisie i przeładowaniu kafel pokazuje obraz w swojej galerii (pełny obraz w treści ucięłaby wysokość podglądu)…
  await page.reload();
  await expect(card.getByRole("button", { name: "Powiększ obraz 1 z 1" })).toHaveCount(1);
  await expect(card.locator("[data-image-embed]")).toHaveCount(0);
  // …a czytnik — między liniami treści, bez powtórki w galerii pod treścią.
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Home");
  await page.keyboard.press(" ");
  const reader = page.getByRole("dialog", { name: title });
  await expect(reader.locator('[data-image-embed] img[src^="blob:"]')).toHaveCount(1);
  await expect(reader.getByRole("button", { name: /Powiększ obraz 1 z/ })).toHaveCount(0);
});

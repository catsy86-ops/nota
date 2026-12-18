import { test, expect } from "@playwright/test";

// Przerwanie rundy quizu (Etap 4 § P3): „✕” z potwierdzeniem w drugim stuknięciu wraca do startu, bez komunikatu o wyniku.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/praca");
});

test("Przerwij rundę wraca do ekranu startowego quizu", async ({ page }) => {
  await page.getByRole("tab", { name: "Quiz" }).click().catch(() => undefined);
  const quiz = page.getByRole("region", { name: "Quiz" });
  await quiz.getByRole("button", { name: /Zacznij|Start|Rozpocznij/ }).first().click();
  await expect(quiz.getByRole("button", { name: "Przerwij rundę" })).toBeVisible();
  // Faza 4 planu wyglądu: „✕” w rogu — pierwsze stuknięcie pyta, drugie przerywa.
  await quiz.getByRole("button", { name: "Przerwij rundę" }).click();
  await expect(quiz.getByText("Pytanie 1 z", { exact: false })).toBeVisible();
  await quiz.getByRole("button", { name: "Potwierdź: przerwij rundę" }).click();
  await expect(quiz.getByRole("button", { name: /przerwij rundę/i })).toHaveCount(0);
  await expect(quiz.getByText("Sprawdź, co umiesz")).toBeVisible();
});

// Fala 1, 1.9 planu dopracowania: odpowiedź, od której przeszliśmy dalej, jest zapisana mimo przerwania rundy —
// pytanie dostaje kartę powtórki, więc ekran startowy pokazuje najbliższy termin.
test("Przerwana runda zachowuje odpowiedzi, od których przeszedłeś dalej", async ({ page }) => {
  await page.getByRole("tab", { name: "Quiz" }).click().catch(() => undefined);
  const quiz = page.getByRole("region", { name: "Quiz" });
  await quiz.getByRole("button", { name: "Zacznij rundę" }).click();
  await quiz.getByRole("group", { name: "Odpowiedzi" }).getByRole("button").first().click();
  await quiz.getByRole("button", { name: "Dalej" }).click();
  await expect(quiz.getByText("Pytanie 2 z", { exact: false })).toBeVisible();
  await quiz.getByRole("button", { name: "Przerwij rundę" }).click();
  await quiz.getByRole("button", { name: "Potwierdź: przerwij rundę" }).click();
  await expect(quiz.getByTestId("due-today")).toContainText("Następne");
});

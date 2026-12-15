import { test, expect } from "@playwright/test";

// Przekaźnik z prawdziwym serwerem (webServer w playwright.config.ts, port 4466).
// Urządzenie A zapisuje notatkę i zamyka się; B z tym samym kodem dostaje ją przez przekaźnik.
// Signaling P2P wskazuje na zamknięty port, więc jedyną drogą jest przekaźnik.

const RELAY = "http://127.0.0.1:4466";
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function randomCode(): string {
  return Array.from({ length: 12 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");
}

async function init(page: import("@playwright/test").Page, code: string) {
  await page.addInitScript(
    ([c, relay]) => {
      localStorage.setItem("kaczy.tour.seen.v1", "1");
      localStorage.setItem("kaczy.relay.v1", relay);
      localStorage.setItem("kaczy.sync.v1", JSON.stringify({ enabled: true, code: c, signaling: ["ws://127.0.0.1:9"] }));
    },
    [code, RELAY],
  );
}

/** Licznik wysyłek do przekaźnika na stronie: w locie, udane po zapisie i chwila ostatniej aktywności. */
function trackRelayPosts(page: import("@playwright/test").Page) {
  const isPost = (r: import("@playwright/test").Request) => r.url().startsWith(RELAY) && r.url().includes("/updates") && r.method() === "POST";
  let inFlight = 0;
  let okAfterSave = 0;
  let saved = false;
  let last = Date.now();
  page.on("request", (r) => { if (isPost(r)) { inFlight++; last = Date.now(); } });
  page.on("requestfailed", (r) => { if (isPost(r)) { inFlight--; last = Date.now(); } });
  page.on("requestfinished", async (r) => {
    if (!isPost(r)) return;
    const ok = (await r.response())?.ok() ?? false;
    inFlight--;
    last = Date.now();
    if (saved && ok) okAfterSave++;
  });
  return {
    markSaved: () => { saved = true; },
    drained: () => okAfterSave > 0 && inFlight === 0 && Date.now() - last > 3000, // > FLUSH_MS (1 s) z zapasem
  };
}

test("notatka z A trafia na B przez przekaźnik, gdy A jest już wyłączone", async ({ browser }) => {
  const code = randomCode();
  const title = `Z przekaźnika ${code.slice(0, 4)}`;

  const ctxA = await browser.newContext();
  const a = await ctxA.newPage();
  await init(a, code);
  await a.goto("/");
  await a.getByText("Zapisz notatkę...").click();
  await a.getByPlaceholder("Tytuł").fill(title);
  // A zamyka się dopiero, gdy przekaźnik dostał wszystko: po zapisie przyszedł udany POST, żaden nie jest w locie
  // i przez 3 s nic nie wyszło. Samo czekanie na pierwszy POST łapało pod obciążeniem spóźniony POST stanu
  // początkowego albo pierwszą z kilku wysyłek zapisu — reszta ginęła z zamknięciem kontekstu.
  const relay = trackRelayPosts(a);
  relay.markSaved();
  await a.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect.poll(() => relay.drained(), { timeout: 30_000 }).toBe(true);
  await ctxA.close();

  const ctxB = await browser.newContext();
  const b = await ctxB.newPage();
  await init(b, code);
  await b.goto("/");
  await expect(b.getByText(title).first()).toBeVisible({ timeout: 30_000 });
  await ctxB.close();
});

test("kod z innym pokojem nie widzi notatki z przekaźnika", async ({ browser }) => {
  const code = randomCode();
  const other = randomCode();
  const title = `Tajne ${code.slice(0, 4)}`;

  const ctxA = await browser.newContext();
  const a = await ctxA.newPage();
  await init(a, code);
  await a.goto("/");
  await a.getByText("Zapisz notatkę...").click();
  await a.getByPlaceholder("Tytuł").fill(title);
  const posted = a.waitForResponse(
    (r) => r.url().startsWith(RELAY) && r.url().includes("/updates") && r.request().method() === "POST",
    { timeout: 30_000 },
  );
  await a.getByRole("button", { name: "Zapisz", exact: true }).click();
  await posted;
  await ctxA.close();

  const ctxB = await browser.newContext();
  const b = await ctxB.newPage();
  await init(b, other);
  await b.goto("/");
  // Dajemy czas na pobranie (drugi pokój jest pusty) — notatki obcego kodu nie ma.
  await b.waitForTimeout(3_000); // czas: sprawdzamy brak — czas na pobranie z przekaźnika
  await expect(b.getByText(title)).toHaveCount(0);
  await ctxB.close();
});

test("Q4.2: po przerwie komunikat „1 notatka zmieniona na innym urządzeniu” i lista z przejściem do notatki", async ({ browser }) => {
  const code = randomCode();
  const title = `Gdy mnie nie było ${code.slice(0, 4)}`;
  const ctxA = await browser.newContext();
  const a = await ctxA.newPage();
  await init(a, code);
  await a.goto("/");
  await a.getByText("Zapisz notatkę...").click();
  await a.getByPlaceholder("Tytuł").fill(title);
  const posted = a.waitForResponse(
    (r) => r.url().startsWith(RELAY) && r.url().includes("/updates") && r.request().method() === "POST",
    { timeout: 30_000 },
  );
  await a.getByRole("button", { name: "Zapisz", exact: true }).click();
  expect((await posted).ok()).toBe(true);
  await ctxA.close();

  const ctxB = await browser.newContext();
  const b = await ctxB.newPage();
  await init(b, code);
  await b.goto("/");
  await expect(b.getByText("1 notatka zmieniona na innym urządzeniu")).toBeVisible({ timeout: 30_000 });
  await b.getByRole("button", { name: "Pokaż" }).click();
  const list = b.getByTestId("away-changes");
  await list.getByRole("button", { name: new RegExp(title) }).click();
  await expect(list).toBeHidden();
  await expect(b.getByPlaceholder("Tytuł")).toHaveValue(title);
  await ctxB.close();
});

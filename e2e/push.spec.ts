import { test, expect, type Request } from "@playwright/test";

// Headless Chromium nie ma usługi push — subskrypcję podstawiamy, a serwer `push-server/` udaje `page.route`.
const SERVER = "https://push.test";
// Klucz publiczny P-256 (65 bajtów, base64url) — wystarczy do porównania w `enablePush`.
const TOKEN = "e2e-token-0123456789-abcdefghij";
const VAPID = "BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

test("powiadomienia przy zamkniętej aplikacji: włączenie wysyła harmonogram, próbne i wyłączenie idą do serwera", async ({ page, context }) => {
  await context.grantPermissions(["notifications"]);
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    let sub: object | null = null;
    const fake = (key: BufferSource) => ({
      endpoint: "https://fcm.googleapis.com/fcm/send/e2e",
      options: { applicationServerKey: key },
      toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/e2e", keys: { p256dh: "BPk", auth: "xyz" } }),
      unsubscribe: async () => { sub = null; return true; },
    });
    PushManager.prototype.getSubscription = async function () { return sub as PushSubscription | null; };
    PushManager.prototype.subscribe = async function (o?: PushSubscriptionOptionsInit) {
      sub = fake(o!.applicationServerKey as BufferSource);
      return sub as unknown as PushSubscription;
    };
  });

  const calls: Request[] = [];
  await page.route(`${SERVER}/**`, async (route) => {
    calls.push(route.request());
    const path = new URL(route.request().url()).pathname;
    if (path === "/vapid") return route.fulfill({ json: { publicKey: VAPID } });
    // Jak prawdziwy serwer: ścieżki zmieniające dane wymagają tokenu.
    if (route.request().headers().authorization !== `Bearer ${TOKEN}`) return route.fulfill({ status: 401, json: { error: "unauthorized" } });
    if (path === "/schedule") return route.fulfill({ json: { ok: true, items: 0 } });
    return route.fulfill({ json: { ok: true } });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Ustawienia" }).first().click();
  await page.getByRole("tab", { name: "Powiadomienia" }).click();

  await page.getByText("Mam własny serwer powiadomień").click();
  await page.getByLabel("Adres serwera powiadomień").fill("push.test/");
  // Bez tokenu nie da się włączyć.
  await expect(page.getByRole("button", { name: "Włącz", exact: true })).toBeDisabled();
  // Zły token: serwer odpowiada 401, a aplikacja mówi, co poprawić, i zostaje wyłączona.
  await page.getByLabel("Token serwera powiadomień").fill("zly-token");
  await page.getByRole("button", { name: "Włącz", exact: true }).click();
  // Włączenie czeka na instalację service workera (kilka MB plików), stąd dłuższy limit.
  await expect(page.getByText("Serwer odrzucił token")).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("status").filter({ hasText: "Wyłączone" })).toBeVisible();

  await page.getByLabel("Token serwera powiadomień").fill(TOKEN);
  await page.getByRole("button", { name: "Włącz", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "zaplanowane terminy" })).toBeVisible({ timeout: 15000 });
  await expect(page.getByLabel("Adres serwera powiadomień")).toHaveValue(SERVER);

  // Każde żądanie do serwera (poza jawnym /vapid) niesie token, a token nie trafia do kopii zapasowej.
  for (const r of calls.filter((c) => new URL(c.url()).pathname !== "/vapid")) expect(r.headers().authorization, r.url()).toMatch(/^Bearer /);
  const stored = await page.evaluate(() => ({ token: localStorage.getItem("kaczy.push.token.v1"), prefs: localStorage.getItem("kaczy.push.v1") }));
  expect(stored.token).toContain(TOKEN);
  expect(stored.prefs).not.toContain(TOKEN);

  const put = calls.find((r) => r.method() === "PUT");
  expect(put?.url()).toBe(`${SERVER}/schedule`);
  const body = put!.postDataJSON() as { subscription: { endpoint: string }; items: unknown[] };
  expect(body.subscription.endpoint).toContain("fcm.googleapis.com");
  expect(Array.isArray(body.items)).toBe(true);

  await page.getByRole("button", { name: "Wyślij próbne" }).click();
  await expect.poll(() => calls.some((r) => r.url() === `${SERVER}/test`)).toBe(true);

  await page.getByRole("button", { name: "Wyłącz", exact: true }).click();
  await expect.poll(() => calls.some((r) => r.url() === `${SERVER}/unsubscribe`)).toBe(true);
  await expect(page.getByRole("status").filter({ hasText: "Wyłączone" })).toBeVisible();
});

test("błędny adres serwera nie włącza powiadomień", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/");
  await page.getByRole("button", { name: "Ustawienia" }).first().click();
  await page.getByRole("tab", { name: "Powiadomienia" }).click();
  await page.getByText("Mam własny serwer powiadomień").click();
  await page.getByLabel("Adres serwera powiadomień").fill("http://serwer.pl");
  await page.getByLabel("Token serwera powiadomień").fill(TOKEN);
  await page.getByRole("button", { name: "Włącz", exact: true }).click();
  await expect(page.getByText("Wpisz adres serwera zaczynający się od https://")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Wyłączone" })).toBeVisible();
});

test("godziny ciszy: włączenie, zmiana godziny i zapis w ustawieniach urządzenia (C1)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/");
  await page.getByRole("button", { name: "Ustawienia" }).first().click();
  await page.getByRole("tab", { name: "Powiadomienia" }).click();
  const row = page.getByTestId("quiet-hours");
  // Po włączeniu dochodzi drugi przełącznik („Inne godziny w weekend”), więc wybieramy po nazwie.
  const quiet = row.getByRole("switch", { name: "Godziny ciszy" });
  await quiet.click();
  await expect(row.getByLabel("Godziny ciszy: początek")).toHaveValue("22:00");
  await row.getByLabel("Godziny ciszy: koniec").fill("06:30");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("kaczy.push.v1") ?? "{}").quiet)).toEqual({ from: "22:00", to: "06:30" });
  await quiet.click();
  await expect(row.getByLabel("Godziny ciszy: początek")).toHaveCount(0);
});

test("poranne podsumowanie: włączenie, zmiana godziny i zapis w ustawieniach urządzenia (C2)", async ({ page }) => {
  // W przeglądarce podsumowanie wysyła serwer, więc przełącznik jest dopiero przy włączonych powiadomieniach (U1.3).
  await page.route("https://push.test/**", (route) => route.fulfill({ json: { ok: true, items: 0 } }));
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    if (!localStorage.getItem("kaczy.push.v1")) localStorage.setItem("kaczy.push.v1", JSON.stringify({ enabled: true, server: "https://push.test" }));
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Ustawienia" }).first().click();
  await page.getByRole("tab", { name: "Powiadomienia" }).click();
  const row = page.getByTestId("morning-summary");
  await row.getByRole("switch").click();
  await expect(row.getByLabel("Poranne podsumowanie: godzina")).toHaveValue("07:00");
  await row.getByLabel("Poranne podsumowanie: godzina").fill("06:15");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("kaczy.push.v1") ?? "{}").morning)).toBe("06:15");
  // 2.8: bez szczegółów — na zablokowanym ekranie nie widać tytułów.
  await row.getByRole("switch", { name: /Podsumowanie bez szczegółów/ }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("kaczy.push.v1") ?? "{}").morningPlain)).toBe(true);
  await row.getByRole("switch", { name: /Poranne podsumowanie/ }).click();
  await expect(row.getByLabel("Poranne podsumowanie: godzina")).toHaveCount(0);
});

test("przycisk „Odłóż”: wybór w Ustawieniach trafia do ustawień urządzenia i do workera (C5)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/");
  await page.getByRole("button", { name: "Ustawienia" }).first().click();
  await page.getByRole("tab", { name: "Powiadomienia" }).click();
  const select = page.getByTestId("snooze-choice").getByRole("combobox", { name: "Przycisk „Odłóż” w powiadomieniu" });
  await expect(select).toHaveValue("in10");
  await select.selectOption("tomorrow9");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("kaczy.push.v1") ?? "{}").snooze)).toBe("tomorrow9");
  // Worker dostaje napis przez Cache Storage.
  await expect.poll(() => page.evaluate(async () => {
    const res = await (await caches.open("notki-push")).match("/__push-snooze");
    return res ? (await res.json()).label : null;
  })).toBe("Odłóż do jutra 9:00");
});

test("historia powiadomień: wpisy najnowsze na górze, wiersz zamyka Ustawienia i otwiera widok (C4)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("/");
  await page.evaluate(async () => {
    const now = Date.now();
    const log = [
      { at: now - 120_000, src: "push", ev: "shown", title: "Zadzwonić do hurtowni", url: "/dzis" },
      { at: now - 60_000, src: "push", ev: "done", title: "Koniec zmiany: Dzień", url: "/grafik" },
    ];
    await (await caches.open("notki-push")).put("/__push-log", new Response(JSON.stringify(log)));
  });
  await page.getByRole("button", { name: "Ustawienia" }).first().click();
  await page.getByRole("tab", { name: "Powiadomienia" }).click();
  const history = page.getByTestId("notify-history");
  await history.getByText("Historia powiadomień (2)").click();
  const rows = history.getByRole("listitem");
  await expect(rows.first()).toContainText("Koniec zmiany: Dzień");
  await expect(rows.first()).toContainText("Gotowe · Web Push");
  await rows.first().getByRole("button").click();
  await expect(page).toHaveURL(/\/grafik$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

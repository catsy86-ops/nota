import { test, expect, type Page } from "@playwright/test";

// B0.2 w laboratorium (lista `docs/qa-praca-telefon.md`, „Warunki trudne”): to, co da się zmierzyć bez prawdziwego
// telefonu — cele dotyku pod rękawice, zapis w trybie samolotowym, 300 zdjęć w pamięci przy procesorze zdławionym ×4.
// Rękawic, słońca, dyktowania i czujników nie da się tu odtworzyć — zostają na telefonie. Pomiar na żądanie:
// `PERF=1 npx playwright test e2e/phone-lab.spec.ts --project=pixel-7`. Tryb budowa (P1.6, cel 52 px):
// `PERF=1 SITE=1 npx playwright test e2e/phone-lab.spec.ts --project=pixel-7 -g "cele dotyku"`.

test.skip(!process.env.PERF, "pomiar tylko na żądanie (PERF=1)");
test.setTimeout(20 * 60_000);

const CPU_RATE = Number(process.env.CPU_RATE ?? 4);
const PHOTOS = Number(process.env.PHOTOS ?? 300);
/** P1.6: „Tryb budowa” (`html[data-site]`) — większy tekst i obszary stuknięcia pod rękawice. */
const SITE = !!process.env.SITE;
/** Cel pod rękawice robocze (Apple HIG / Material: 44–48 px; tryb budowa obiecuje 52 px); WCAG 2.5.8 wymaga 24 px. */
const GLOVE = Number(process.env.GLOVE ?? (SITE ? 52 : 44));

async function seed(page: Page) {
  if (SITE) await page.addInitScript(() => localStorage.setItem("kaczy.siteMode.v1", JSON.stringify("on")));
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.study.workSetupDone.v1", "true");
    const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const now = new Date();
    localStorage.setItem("kaczy.study.reportNudged.v1", day(now));
    localStorage.setItem("kaczy.study.weekReportNudged.v1", day(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7))));
    if (localStorage.getItem("kaczy.study.v1")) return;
    localStorage.setItem("kaczy.study.v1", JSON.stringify({ site: "Lipowa 5", journal: [
      { id: "a", at: Date.now() - 86_400_000, kind: "ok", topic: null, text: "Podejścia w łazience", site: "Lipowa 5", checked: [], images: [] },
      { id: "b", at: Date.now() - 5 * 86_400_000, kind: "ok", topic: null, text: "Pion", site: "Polna 2", checked: [], images: [] },
    ] }));
  });
}

/** Widoczne elementy do stuknięcia mniejsze niż `GLOVE` w którymś wymiarze. */
async function smallTargets(page: Page, scope: string) {
  return page.evaluate(({ scope, glove }) => {
    const root = document.querySelector(scope) ?? document.body;
    const sel = 'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="checkbox"], [role="switch"], [role="radio"], summary';
    const out: { name: string; w: number; h: number }[] = [];
    for (const el of root.querySelectorAll<HTMLElement>(sel)) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || el.closest('[hidden], [aria-hidden="true"], [inert]')) continue;
      if (getComputedStyle(el).visibility === "hidden" || (el as HTMLInputElement).type === "file") continue;
      // Obszar stuknięcia może być większy niż przycisk: `.tap-target::after` w trybie budowa (`src/styles/site.css`).
      const after = getComputedStyle(el, "::after");
      const hitW = after.content !== "none" && after.position === "absolute" ? Math.max(r.width, parseFloat(after.width) || 0) : r.width;
      const hitH = after.content !== "none" && after.position === "absolute" ? Math.max(r.height, parseFloat(after.height) || 0) : r.height;
      if (Math.min(hitW, hitH) >= glove) continue;
      const name = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("data-testid") || el.tagName).trim().replace(/\s+/g, " ").slice(0, 40);
      out.push({ name, w: Math.round(hitW), h: Math.round(hitH) });
    }
    return out;
  }, { scope, glove: GLOVE });
}

test("cele dotyku pod rękawice: Budowa, Dziennik, karta budowy @mobile", async ({ page }, info) => {
  await seed(page);
  await page.goto("/praca");
  await expect(page.getByTestId("site-home")).toBeVisible();
  if (SITE) await expect(page.locator("html")).toHaveAttribute("data-site", "");
  const report: Record<string, { name: string; w: number; h: number }[]> = {};
  report["Budowa"] = await smallTargets(page, "main");
  await page.getByTestId("site-home-card").click();
  await expect(page.getByTestId("site-card")).toBeVisible();
  report["Karta budowy"] = await smallTargets(page, '[data-testid="site-card"]');
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Dziennik" }).click();
  await expect(page.getByText("Podejścia w łazience")).toBeVisible();
  report["Dziennik"] = await smallTargets(page, "main");
  const lines = Object.entries(report).flatMap(([screen, xs]) => [`${screen}: ${xs.length} < ${GLOVE} px`, ...xs.map((x) => `  ${x.w}×${x.h} ${x.name}`)]);
  console.log(lines.join("\n"));
  await info.attach("cele-dotyku.txt", { body: lines.join("\n"), contentType: "text/plain" });
  // WCAG 2.5.8 (24 px) to twarda granica; poniżej 44 px tylko raport — decyzja po próbie w rękawicach.
  const tiny = Object.values(report).flat().filter((x) => Math.min(x.w, x.h) < 24);
  expect(tiny, "cele poniżej 24 px").toEqual([]);
});

test("tryb samolotowy: brak, zdjęcie i początek dnia zapisane bez sieci przeżywają zamknięcie @mobile", async ({ page, context }) => {
  await seed(page);
  await page.goto("/praca");
  await expect(page.getByTestId("site-home")).toBeVisible();
  await context.setOffline(true);
  // Początek dnia, brak, zdjęcie — wszystko bez sieci.
  if ((await page.getByTestId("site-home-main").getAttribute("data-kind")) === "start") await page.getByTestId("site-home-main").click();
  await page.getByTestId("site-home-shortage").click();
  const field = page.getByTestId("site-shortages").getByLabel("Czego brakuje");
  await field.fill("Kolano PEX 16");
  await field.press("Enter");
  await page.getByTestId("site-home-photo-input").setInputFiles({ name: "z.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64") });
  await expect(page.getByText(/Dodano zdjęcie/)).toBeVisible();
  await expect(page.getByTestId("site-home-data")).toContainText("Na telefonie: zapisane");
  // Zamknięcie „aplikacji” bez sieci, potem nowe otwarcie (po powrocie zasięgu — SW jest w tym projekcie wyłączony).
  await page.close();
  await context.setOffline(false);
  const again = await context.newPage();
  await again.goto("/praca");
  await expect(again.getByTestId("site-home-card")).toContainText("Braki 1");
  await expect(again.getByTestId("site-home-day")).toBeVisible();
  await again.getByRole("tab", { name: "Dziennik" }).click();
  await expect(again.locator("main img").first()).toBeAttached();
});

test(`${PHOTOS} zdjęć w pamięci: otwarcie karty i Dziennika przy CPU ×${CPU_RATE} @mobile`, async ({ page }, info) => {
  await seed(page);
  await page.goto("/praca");
  const input = page.getByTestId("site-home-photo-input");
  await expect(input).toBeAttached();
  // Małe, różne zdjęcia (każde z innym skrótem — identyczne liczą się raz). Zdjęcia z dnia dołączają do jednego wpisu
  // budowy, tak jak w aplikacji. Liczy się liczba, nie rozmiar (12 Mpx mierzy `photo-save-perf.spec.ts`).
  const jpeg = async (i: number) => Buffer.from(await page.evaluate(async (i) => {
    const c = new OffscreenCanvas(1600, 1200);
    const g = c.getContext("2d")!;
    g.fillStyle = `hsl(${(i * 37) % 360} 40% 50%)`; g.fillRect(0, 0, 1600, 1200);
    g.fillStyle = "#123"; g.font = "200px sans-serif"; g.fillText(String(i), 300, 700);
    const b = new Uint8Array(await (await c.convertToBlob({ type: "image/jpeg", quality: 0.85 })).arrayBuffer());
    let s = ""; for (let k = 0; k < b.length; k += 0x8000) s += String.fromCharCode(...b.subarray(k, k + 0x8000));
    return btoa(s);
  }, i), "base64");
  for (let i = 0; i < PHOTOS; i++) {
    await input.setInputFiles({ name: `z${i}.jpg`, mimeType: "image/jpeg", buffer: await jpeg(i) });
    if (i % 25 === 24) await expect(page.getByTestId("site-home-data")).not.toContainText("zdjęcia w kolejce", { timeout: 60_000 });
  }
  await expect(page.getByTestId("site-home-data")).not.toContainText("zdjęcia w kolejce", { timeout: 120_000 });

  await page.reload();
  await expect(page.getByTestId("site-home")).toBeVisible();
  // Pasek dnia liczy dzisiejsze zdjęcia — dowód, że wszystkie są zapisane.
  await expect(page.getByTestId("site-home-day")).toContainText(new RegExp(`${PHOTOS} zdj`.replace(/^1 zdj/, "1 zdjęcie")));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_RATE });
  // Czas liczy strona: od kliknięcia do dwóch klatek po pojawieniu się elementu (jak `scripts/measure-praca.mjs`).
  // Lokatory Playwrighta pod dławieniem liczą nazwy dostępności po całym DOM i zawyżają wynik (docs/PERFORMANCE.md).
  const timed = (click: string, ready: string) => page.evaluate(({ click, ready }) => new Promise<number>((done) => {
    const t0 = performance.now();
    const el = document.querySelector<HTMLElement>(click)!;
    // Zakładki Radix przełączają się na `mousedown` — pełna sekwencja jak przy stuknięciu.
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"]) el.dispatchEvent(new (type.startsWith("pointer") ? PointerEvent : MouseEvent)(type, { bubbles: true, button: 0 }));
    el.click();
    const tick = () => {
      if (document.querySelector(ready)?.getBoundingClientRect().height) requestAnimationFrame(() => requestAnimationFrame(() => done(Math.round(performance.now() - t0))));
      else requestAnimationFrame(tick);
    };
    tick();
  }), { click, ready });
  const JOURNAL_TAB = '[role="tab"][id$="-trigger-journal"]';
  const JOURNAL_READY = '[data-testid="study-journal"] ul[aria-label="Zdjęcia wpisu"] img';
  // PROFILE=ścieżka: profil CPU pierwszego wejścia do Dziennika (najlepiej na buildzie bez minifikacji).
  if (process.env.PROFILE) {
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.start");
    console.log("profilowane wejście do Dziennika:", await timed(JOURNAL_TAB, JOURNAL_READY), "ms");
    const { profile } = await cdp.send("Profiler.stop");
    (await import("node:fs")).writeFileSync(process.env.PROFILE, JSON.stringify(profile));
    await page.getByRole("tab", { name: "Budowa" }).click();
    await expect(page.getByTestId("site-home")).toBeVisible();
  }
  const card: number[] = [];
  const journal: number[] = [];
  for (let r = 0; r < 5; r++) {
    card.push(await timed('[data-testid="site-home-card"]', '[data-testid="site-card"]'));
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("site-card")).toBeHidden();
    journal.push(await timed(JOURNAL_TAB, JOURNAL_READY));
    await page.getByRole("tab", { name: "Budowa" }).click();
    await expect(page.getByTestId("site-home")).toBeVisible();
  }
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  const med = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const line = `${PHOTOS} zdjęć, CPU ×${CPU_RATE}: karta budowy mediana ${med(card)} ms (${card.join(", ")}), Dziennik do pierwszej miniatury mediana ${med(journal)} ms (${journal.join(", ")})`;
  console.log(line);
  await info.attach("300-zdjec.txt", { body: line, contentType: "text/plain" });
});

import { test, expect, type Page } from "@playwright/test";
import { openSection, seedNotes, untilStill } from "./helpers";

// Plan-nowy 2.8 (Powłoka 3.11): cele dotyku ≥ 44 px na ekranie telefonu, a nie tylko tabletu (`touch-targets.spec.ts`).
// Przegląd wszystkich widocznych elementów do stuknięcia na głównych ekranach — nowy za mały przycisk od razu tu wychodzi.
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const T = new Date(2026, 9, 14, 12, 0).getTime();
/** Notatka z terminem: na Dziś i w Terminach pojawiają się przyciski „Gotowe / Jutro / +1 h / ⋯”. */
const NOTES = [{ id: "a", title: "Kafel", content: "Treść", color: "default", pinned: false, archived: false, labels: [], createdAt: T, updatedAt: T, reminder: T + 3600_000 }];
const ROUTES = ["/", "/dzis", "/przypomnienia", "/kalendarz", "/grafik", "/praca", "/dlugi"];

/**
 * Elementy do stuknięcia mniejsze niż 44×44 px. Bez `scope` liczy się to, co widać na ekranie. Ze `scope` (selektor okna)
 * całe okno, także część do przewinięcia i przyciski nieaktywne: po wpisaniu nazwy mają ten sam rozmiar.
 */
async function smallTargets(page: Page, scope?: string): Promise<string[]> {
  return page.evaluate((sel) => {
    const root: ParentNode | null = sel ? document.querySelector(sel) : document;
    if (!root) return [`(brak okna ${sel})`];
    const out: string[] = [];
    for (const el of root.querySelectorAll<HTMLElement>("button, a[href], [role=button], [role=tab], [role=radio], [role=checkbox], [role=switch]")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (!sel && (r.bottom < 0 || r.top > innerHeight)) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.opacity === "0") continue;
      if (cs.pointerEvents === "none" && !(sel && el.matches(":disabled"))) continue;
      let { left, right, top, bottom } = r;
      const grow = (l: number, t: number, rr: number, b: number) => {
        left = Math.min(left, l); top = Math.min(top, t); right = Math.max(right, rr); bottom = Math.max(bottom, b);
      };
      // Cel dotyku to przycisk plus niewidzialne `::after` wystające poza niego. `inset` liczy się od wnętrza obrysu,
      // więc obrys (przełącznik ma 2 px) trzeba odjąć — inaczej cel wychodziłby większy niż naprawdę.
      const a = getComputedStyle(el, "::after");
      if (a.content !== "none" && a.position === "absolute") {
        const px = (v: string) => (v.endsWith("px") ? parseFloat(v) : 0);
        grow(
          r.left + px(cs.borderLeftWidth) + px(a.left),
          r.top + px(cs.borderTopWidth) + px(a.top),
          r.right - px(cs.borderRightWidth) - px(a.right),
          r.bottom - px(cs.borderBottomWidth) - px(a.bottom),
        );
      }
      // Stuknięcie w etykietę dookoła przełącza pole, więc etykieta też jest celem.
      const label = el.closest("label");
      if (label) {
        const l = label.getBoundingClientRect();
        grow(l.left, l.top, l.right, l.bottom);
      }
      const w = Math.round(right - left);
      const h = Math.round(bottom - top);
      if (w < 44 || h < 44) {
        const by = el.getAttribute("aria-labelledby");
        const name = el.getAttribute("aria-label") || (by && document.getElementById(by)?.textContent) || el.textContent?.trim() || el.tagName;
        out.push(`${w}×${h} „${name.slice(0, 40)}”`);
      }
    }
    return out;
  }, scope);
}

/**
 * Napisy wystające poza swój przycisk, na całej stronie. `coarse:min-w-11` w `ui/button.tsx` zdejmuje domyślną ochronę
 * „nie węższy niż napis”, więc w ciasnym rzędzie przycisk potrafi się ścisnąć bardziej niż tekst („Dodaj premię”, 768 px).
 */
async function spilledLabels(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("button, a[href], [role=button], [role=tab]")) {
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8 || el.closest(".sr-only")) continue;
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const host = n.parentElement!;
        // Tekst ucięty wielokropkiem ma prostokąt szerszy niż widać, a napis tylko dla czytnika (`sr-only`, także
        // `max-[399px]:sr-only`) siedzi w pudełku 1 px.
        let hidden = false;
        for (let p: HTMLElement | null = host; p && p !== el; p = p.parentElement) hidden ||= p.offsetWidth <= 1;
        if (hidden || !n.textContent?.trim() || host.closest(".truncate, [class*='line-clamp']")) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const t = range.getBoundingClientRect();
        if (t.width && (t.left < r.left - 1 || t.right > r.right + 1)) {
          out.push(`${Math.round(r.width)} px „${n.textContent.trim().slice(0, 40)}” (${Math.round(t.width)} px)`);
          break;
        }
      }
    }
    return out;
  });
}

for (const width of [360, 390, 768]) {
  test(`${width} px: napis mieści się w swoim przycisku @mobile`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.clock.setFixedTime(T);
    await seedNotes(page, NOTES);
    const problems: string[] = [];
    for (const route of ROUTES) {
      await page.goto(route);
      await expect(page.locator("main").first()).toBeVisible();
      await page.waitForTimeout(1200); // czas: leniwe widoki i animacje wejścia na wielu stronach naraz
      problems.push(...(await spilledLabels(page)).map((s) => `${route}: ${s}`));
    }
    expect(problems, "napis wystaje z przycisku").toEqual([]);
  });
}

test("telefon 390 px: każdy widoczny przycisk ma cel dotyku co najmniej 44 px @mobile", async ({ page }) => {
  await page.clock.setFixedTime(T);
  await seedNotes(page, NOTES);
  const problems: string[] = [];
  for (const route of ROUTES) {
    await page.goto(route);
    await expect(page.locator("main").first()).toBeVisible();
    // Leniwe widoki (Kalendarz, Grafik, Praca) — chwila na wyrenderowanie treści i wejście animacji.
    await page.waitForTimeout(1200); // czas: leniwe widoki i animacje wejścia na wielu stronach naraz
    const small = await smallTargets(page);
    problems.push(...small.map((s) => `${route}: ${s}`));
  }
  expect(problems, "za małe cele dotyku").toEqual([]);
});

// Krok 5.7: to samo w najważniejszych oknach. Tekst 100 % zamiast domyślnych na telefonie 112,5 %: wszystko jest w `rem`,
// więc przy większym tekście przycisk 40 px ma 45 px i za mały cel byłby niewidoczny.
test.describe("okna przy tekście 100 %", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(T);
    await seedNotes(page, NOTES);
    await page.addInitScript(() => {
      localStorage.setItem("kaczy.textSize.v1", "1");
      localStorage.setItem("kaczy.motion.v1", "reduced");
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  /** Otwarte okno (`selector`) stoi w miejscu i nie ma za małych celów. */
  async function expectTargets(page: Page, selector: string, name: string) {
    await untilStill(page.locator(selector));
    expect(await smallTargets(page, selector), `${name}: za małe cele dotyku`).toEqual([]);
  }

  const DIALOG = '[role="dialog"][data-state="open"]';

  test("Ustawienia, Ogólne @mobile", async ({ page }) => {
    await page.goto("/?settings=ogolne");
    const dialog = page.getByRole("dialog", { name: "Ustawienia" });
    await expect(dialog.getByRole("tab", { name: "Ogólne" })).toHaveAttribute("data-state", "active");
    await expect(dialog.getByRole("switch", { name: "Sprawdzanie pisowni" })).toBeAttached();
    await expectTargets(page, DIALOG, "Ogólne");
  });

  for (const [param, tab, label] of [["praca", "Praca", "Wystawiam faktury"], ["powiadomienia", "Powiadomienia", "Skrzynka na znaczku aplikacji"]]) {
    test(`Ustawienia, ${tab} @mobile`, async ({ page }) => {
      await page.goto(`/?settings=${param}`);
      const dialog = page.getByRole("dialog", { name: "Ustawienia" });
      await expect(dialog.getByRole("switch", { name: label })).toBeAttached();
      await expectTargets(page, DIALOG, tab);
    });
  }

  test("Ustawienia, Kopia i dane z rozwiniętymi rzadszymi ustawieniami @mobile", async ({ page }) => {
    await page.goto("/?settings=kopia");
    const dialog = page.getByRole("dialog", { name: "Ustawienia" });
    await expect(dialog.getByRole("button", { name: "Pobierz pełną kopię teraz" })).toBeVisible();
    await dialog.getByRole("button", { name: /^Pokaż: kopia automatyczna/ }).click();
    await expect(dialog.getByText("Raport diagnostyczny", { exact: true })).toBeAttached();
    await expectTargets(page, DIALOG, "Kopia i dane");
  });

  test("okno „Nowy termin” @mobile", async ({ page }) => {
    await page.goto("/przypomnienia");
    await page.getByRole("button", { name: "Nowy termin" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Nowy termin" });
    await dialog.getByLabel("Treść nowej notatki z terminem").fill("Wizyta u lekarza");
    await expect(dialog.getByRole("button", { name: "Utwórz notatkę z terminem" })).toBeEnabled();
    await expectTargets(page, DIALOG, "Nowy termin");
  });

  test("arkusz „Przypomnienie” w nowej notatce @mobile", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Nowa notatka", exact: true }).click();
    await page.getByRole("button", { name: "Przypomnienie", exact: true }).first().click();
    const sheet = page.getByRole("dialog", { name: "Przypomnienie" });
    await sheet.getByRole("group", { name: "Dzień terminu" }).getByRole("button", { name: "Jutro", exact: true }).click();
    // Pod arkuszem jest otwarty kompozytor, więc okno wskazuje jego własna grupa.
    await expectTargets(page, `${DIALOG}:has([aria-label="Dzień terminu"])`, "Przypomnienie");
  });

  test("Praca: okno „Nowa budowa”, budowa i zlecenie @mobile", async ({ page }) => {
    await page.goto("/praca");
    await page.getByRole("tab", { name: "Dziennik" }).click();
    await page.getByRole("button", { name: /Nowa budowa/ }).first().click();
    const dialog = page.getByRole("dialog", { name: "Nowa budowa" });
    await dialog.getByLabel("Nazwa budowy").fill("Lipowa 5");
    await expect(dialog.getByRole("button", { name: "Utwórz budowę" })).toBeEnabled();
    await expectTargets(page, DIALOG, "Nowa budowa");

    await dialog.getByRole("button", { name: "Zlecenie własne" }).click();
    await expect(page.getByRole("dialog", { name: "Nowe zlecenie" })).toBeVisible();
    await expectTargets(page, DIALOG, "Nowe zlecenie");
  });

  test("Praca: karta budowy, wszystkie części @mobile", async ({ page }) => {
    await page.addInitScript((at) => {
      if (sessionStorage.getItem("seeded-touch-card")) return;
      sessionStorage.setItem("seeded-touch-card", "1");
      localStorage.setItem("kaczy.study.v1", JSON.stringify({
        site: "Lipowa 5",
        journal: [{ id: "a", at, kind: "ok", topic: null, text: "Piony", site: "Lipowa 5", checked: [], images: [], fittings: [{ name: "Kolano naścienne 16", qty: 12 }] }],
      }));
    }, T - 3600_000);
    await page.goto("/praca");
    await page.getByRole("tab", { name: "Dziennik" }).click();
    await page.getByTestId("study-journal").getByRole("button", { name: "Lipowa 5: karta budowy" }).click();
    const card = page.getByTestId("site-card");
    await expect(card).toBeVisible();
    // Wszystkie części naraz w raporcie: jedna za mała ikona nie chowa pozostałych.
    const problems: string[] = [];
    for (const name of ["Dziś", "Materiał", "Punkty", "Pieniądze", "Papiery"] as const) {
      await openSection(card, name);
      const panel = card.getByRole("tabpanel", { name, exact: true });
      await expect(panel.getByRole("button").first()).toBeVisible();
      await untilStill(card);
      problems.push(...(await smallTargets(page, '[data-testid="site-card"]')).map((s) => `${name}: ${s}`));
    }
    expect(problems, "karta budowy: za małe cele dotyku").toEqual([]);
  });
});

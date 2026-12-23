import { test, expect, type Page } from "@playwright/test";

/**
 * PW1 (WCAG 2.2, 2.4.11): element z fokusem klawiatury nie chowa się pod przyklejonym nagłówkiem ani dolnym paskiem.
 * Przeglądarka sama przewija stronę za fokusem; `scroll-padding-block` na `html` mówi jej, ile miejsca zajmują paski.
 * Nagłówek chowa się przy przewijaniu w dół, ale wraca przy przewijaniu w górę — liczymy go zawsze jako widoczny.
 */
const VIEWS = ["/cwiczenia", "/praca", "/grafik"];

async function open(page: Page, path: string) {
  await page.addInitScript(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto(path);
  await expect(page.locator("main h1")).toBeVisible();
  await expect(page.locator("main").getByText(/^Ładowanie/)).toHaveCount(0);
  // Dział doładowuje się po główce: czekamy, aż strona będzie wyższa od okna i przestanie rosnąć.
  await page.waitForFunction(() => {
    const w = window as unknown as { __h?: number; __n?: number };
    const h = document.documentElement.scrollHeight;
    w.__n = h === w.__h && h > innerHeight + 100 ? (w.__n ?? 0) + 1 : 0;
    w.__h = h;
    return w.__n >= 5;
  }, undefined, { polling: 100 });
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue("--app-header-h"))).toMatch(/^\d/);
}

/** Miejsce zajęte przez paski i to, co z elementu widać między nimi. */
const measure = () => {
  const headerH = parseFloat(document.documentElement.style.getPropertyValue("--app-header-h"));
  const nav = document.querySelector<HTMLElement>("[data-shell-nav]");
  const bottom = innerHeight - (nav && getComputedStyle(nav).display !== "none" ? nav.offsetHeight : 0);
  return { headerH, bottom };
};

for (const path of VIEWS) {
  test(`fokus nie chowa się pod paskami: ${path} @mobile`, async ({ page }) => {
    // Niskie okno: więcej elementów poza ekranem, a paski zajmują większą jego część.
    await page.setViewportSize({ width: page.viewportSize()!.width, height: 560 });
    await open(page, path);
    // Grafik na telefonie: jednorazowa podpowiedź nad paskiem, do zamknięcia przy pierwszej wizycie.
    const hint = page.getByRole("button", { name: "Rozumiem" });
    if (await hint.isVisible()) await hint.click();
    const { headerH, bottom } = await page.evaluate(measure);
    const result = await page.evaluate(async ({ headerH, bottom }) => {
      const main = document.querySelector("main")!;
      const pinned = (el: HTMLElement | null): boolean => !!el && el !== main && (/sticky|fixed/.test(getComputedStyle(el).position) || pinned(el.parentElement));
      const all = [...main.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input, select, textarea, [tabindex='0']")]
        // Tylko to, co przewija strona: elementy przyklejone, w dialogach i w poziomych paskach mają własne przewijanie.
        .filter((el) => el.checkVisibility({ visibilityProperty: true }) && el.offsetHeight > 0 && el.offsetHeight < 200
          && !el.closest("[role='dialog'], .sr-only") && !pinned(el));
      const bad: string[] = [];
      let scrolled = 0;
      for (const el of all) {
        for (const from of [0, document.documentElement.scrollHeight]) {
          (document.activeElement as HTMLElement | null)?.blur();
          window.scrollTo({ top: from, behavior: "instant" });
          const start = window.scrollY;
          el.focus();
          // WebKit przewija do fokusu dopiero w następnej klatce.
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          if (document.activeElement !== el) continue;
          if (window.scrollY === start) continue; // strona stała: element był już w oknie albo nie ma czego przewijać
          scrolled++;
          const r = el.getBoundingClientRect();
          const name = el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 40) || el.tagName;
          if (r.top < headerH - 1) bad.push(`pod nagłówkiem: ${name} (góra ${Math.round(r.top)}, nagłówek ${headerH})`);
          // Środek elementu pod innym przyklejonym paskiem (paleta zmian w Grafiku) — też niewidoczny.
          const x = r.left + r.width / 2;
          const over = x > 0 && x < innerWidth ? document.elementFromPoint(x, r.top + r.height / 2) as HTMLElement | null : null;
          if (over && over !== el && !el.contains(over) && !over.contains(el) && pinned(over)) bad.push(`pod innym paskiem: ${name}`);
          if (r.bottom > bottom + 1) bad.push(`pod dolnym paskiem: ${name} (dół ${Math.round(r.bottom)}, pasek od ${bottom})`);
        }
      }
      return { bad, scrolled };
    }, { headerH, bottom });
    test.info().annotations.push({ type: "przewinięcia", description: String(result.scrolled) });
    console.log(`${path}: przewinięć ${result.scrolled}, zasłoniętych ${result.bad.length}`);
    // Bez przewinięć test niczego by nie sprawdził.
    expect(result.scrolled).toBeGreaterThan(2);
    expect(result.bad).toEqual([]);
  });
}

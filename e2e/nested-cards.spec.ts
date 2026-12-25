import { test, expect, type Page } from "@playwright/test";
import { seedNotes, openJournalTool } from "./helpers";

/**
 * W3.3 (plan warstwy wizualnej): karta w karcie tylko jako wariant bez własnego obramowania (`inset`); nigdy dwa widoczne
 * obramowania bliżej niż 12 px. Test mierzy DOM: dla każdego elementu „kartopodobnego” (obramowanie, zaokrąglenie ≥ 6 px,
 * ≥ 120 × 40 px, nie kontrolka formularza) szuka najbliższego takiego przodka i liczy odstęp między obramowaniami.
 * Wyjątek: zaznaczona pigułka przełącznika segmentowego (`span.absolute.inset-0` w torze `bg-muted/40`) — celowy wzorzec.
 * Poziome odstępy liczą się zawsze, pionowe tylko gdy dziecko mieści się w rodzicu (okna przewijają się).
 */
async function nestedBorders(page: Page): Promise<string[]> {
  await page.waitForLoadState("networkidle");
  // Treść zakładki wjeżdża z boku o 12 px (`ui/tab-slide.ts`): pomiar w ruchu dawał odstęp 9 px zamiast 21.
  await page.waitForFunction(() => document.getAnimations().every((a) => !(a.timeline instanceof DocumentTimeline) || a.playState !== "running" || a.effect?.getTiming().iterations === Infinity));
  return page.evaluate(() => {
    const visibleBorder = (cs: CSSStyleDeclaration) => {
      if (!parseFloat(cs.borderTopWidth) || cs.borderTopStyle === "none") return false;
      const alpha = /\/\s*([\d.]+)/.exec(cs.borderTopColor)?.[1] ?? /rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)/.exec(cs.borderTopColor)?.[1];
      return alpha === undefined ? true : parseFloat(alpha) > 0.08;
    };
    const cardish = (el: Element) => {
      if (/^(INPUT|SELECT|TEXTAREA|BUTTON|A|LABEL)$/.test(el.tagName) || el.getAttribute("role") === "switch") return false;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return visibleBorder(cs) && parseFloat(cs.borderTopLeftRadius) >= 6 && r.width >= 120 && r.height >= 40;
    };
    const name = (e: Element) => `${e.tagName.toLowerCase()}.${String((e as HTMLElement).className).split(/\s+/).slice(0, 6).join(".")}`;
    const out: string[] = [];
    document.querySelectorAll("main *, [role=dialog] *").forEach((el) => {
      if (!cardish(el)) return;
      let p = el.parentElement;
      while (p && !cardish(p)) p = p.parentElement;
      if (!p) return;
      if (el.matches("span.absolute.inset-0") && p.className.includes("bg-muted/40")) return;
      const a = el.getBoundingClientRect();
      const b = p.getBoundingClientRect();
      const inside = a.top >= b.top && a.bottom <= b.bottom;
      const gap = Math.min(a.left - b.left, b.right - a.right, inside ? a.top - b.top : 99, inside ? b.bottom - a.bottom : 99);
      if (gap < 12) out.push(`odstęp ${gap.toFixed(0)} px: ${name(el)} w ${name(p)} („${(el.textContent ?? "").trim().slice(0, 40)}”)`);
    });
    return out;
  });
}

test.use({ viewport: { width: 1280, height: 900 } });

test("Ustawienia: żadna karta nie leży w karcie bliżej niż 12 px", async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem("kaczy.tour.seen.v1", "1"); });
  for (const card of ["wyglad", "ogolne", "kopia", "sync"]) {
    await page.goto(`/?settings=${card}`);
    await page.getByRole("dialog", { name: "Ustawienia" }).waitFor();
    expect(await nestedBorders(page), `ustawienia-${card}`).toEqual([]);
  }
});

test("Praca: karta budowy z wyceną i zakładki Pracy bez kart w kartach", async ({ page }) => {
  await seedNotes(page, []);
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({ journal: [{ id: "a", at: Date.now() - 3_600_000, kind: "ok", topic: null, text: "Start", site: "Lipowa 5", checked: [], images: [] }] }));
  });
  await page.goto("/praca");
  for (const tab of ["Budowa", "Klienci", "Plany", "Nauka"]) {
    await page.getByRole("tab", { name: tab }).click();
    expect(await nestedBorders(page), `praca-${tab}`).toEqual([]);
  }
  await page.getByRole("tab", { name: "Dziennik" }).click();
  const list = page.getByTestId("jobs-dialog");
  await expect(async () => {
    await openJournalTool(page, "jobs-open");
    await expect(list).toBeVisible({ timeout: 1000 });
  }).toPass();
  await list.getByRole("button", { name: "Nowe zlecenie" }).click();
  await page.getByLabel("Nazwa zlecenia").fill("Kowalski kran");
  await page.getByLabel("Klient", { exact: true }).fill("Jan Kowalski");
  await page.getByRole("button", { name: "Utwórz zlecenie" }).click();
  const card = page.getByTestId("site-card");
  const form = card.getByRole("form", { name: "Nowa pozycja wyceny" });
  await form.getByLabel("Nazwa pozycji").fill("Montaż instalacji");
  await form.getByLabel("Cena za jednostkę (zł)").fill("1000");
  await form.getByRole("button", { name: "Dodaj" }).click();
  await expect(card.getByTestId("quote-doc")).toBeVisible();
  expect(await nestedBorders(page), "praca-dziennik: wycena").toEqual([]);
  for (const tab of ["Dziś", "Materiał", "Punkty", "Papiery"]) {
    await card.getByRole("tab", { name: tab }).click();
    expect(await nestedBorders(page), `karta budowy / ${tab}`).toEqual([]);
  }
});

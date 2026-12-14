import { test, expect, type Page } from "@playwright/test";
import { seedNotes } from "./helpers";
import { SHIFT_TEST_PATTERNS, SHIFT_TEST_TYPES, withLegacyShifts } from "./helpers/shiftSeed";

// Plan wyglądu i UX 2026-12-13, Faza 2: najmniejszy tekst na telefonie przy domyślnym rozmiarze (dotyk → 112,5 %, DW-6).
// Próg: 12 px dla podpisu przy ikonie (dolny pasek, „Więcej”), 13 px dla reszty. Mierzymy widoczne węzły tekstu
// na pierwszym ekranie i po przewinięciu — wszystko, co da się przeczytać bez otwierania okien.

const MIN = 13;
const MIN_WITH_ICON = 12;
const T = new Date("2026-10-14T12:00:00").getTime();

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

async function prepare(page: Page) {
  await page.clock.setFixedTime(T);
  await seedNotes(page, [
    { id: "m-1", title: "Zakupy", content: "Mleko, chleb", color: "default", pinned: true, archived: false, labels: ["dom"], createdAt: T, updatedAt: T },
  ]);
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    localStorage.setItem("kaczy.motion.v1", "reduced");
    if (sessionStorage.getItem("min-text-seeded")) return;
    sessionStorage.setItem("min-text-seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({
      journal: [{ id: "a", at: new Date("2026-10-13T09:00:00").getTime(), kind: "ok", topic: null, text: "Start", site: "Lipowa 5", checked: [], images: [] }],
    }));
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
}

interface Small { text: string; px: number; icon: boolean; where: string }

/** Widoczne węzły tekstu mniejsze niż próg; `icon` = w tym samym przycisku albo linku jest ikona (svg). */
function smallText(page: Page, min: number, minWithIcon: number): Promise<Small[]> {
  return page.evaluate(([min, minWithIcon]) => {
    const out: Small[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim();
      const el = node.parentElement;
      if (!text || !el || el.closest("[aria-hidden=true], .sr-only, svg, [hidden]")) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) continue;
      const px = parseFloat(cs.fontSize);
      const host = el.closest("button, a, [role=button], [role=tab], [role=menuitem], label, li") ?? el.parentElement;
      const icon = !!host?.querySelector("svg");
      if (px >= (icon ? minWithIcon : min)) continue;
      const cls = (el.getAttribute("class") ?? "").split(/\s+/).filter((c) => /text-|ui-|title-/.test(c)).join(" ");
      out.push({ text: text.slice(0, 40), px: Math.round(px * 10) / 10, icon, where: `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ""}` });
    }
    return out;
  }, [min, minWithIcon] as const);
}

const VIEWS: { name: string; open: (page: Page) => Promise<void> }[] = [
  { name: "notatki", open: async (page) => { await page.goto("/"); await expect(page.getByText("Zakupy").first()).toBeVisible(); } },
  { name: "dzis", open: async (page) => { await page.goto("/dzis"); await expect(page.getByTestId("today-card")).toBeVisible(); } },
  { name: "przypomnienia", open: async (page) => { await page.goto("/przypomnienia"); } },
  { name: "kalendarz", open: async (page) => { await page.goto("/kalendarz"); await expect(page.getByRole("grid").first()).toBeVisible(); } },
  {
    name: "grafik",
    open: async (page) => {
      await withLegacyShifts(page, { types: SHIFT_TEST_TYPES, patterns: SHIFT_TEST_PATTERNS }, "min-text-shifts");
      await expect(page.getByRole("grid").first()).toBeVisible();
    },
  },
  { name: "praca", open: async (page) => { await page.goto("/praca"); } },
  {
    name: "dziennik",
    open: async (page) => {
      await page.goto("/praca");
      await page.getByRole("tab", { name: "Dziennik" }).click();
      await expect(page.locator("[data-journal-entry]").first()).toBeVisible();
    },
  },
];

for (const view of VIEWS) {
  test(`najmniejszy tekst przy 390 px: ${view.name} @mobile`, async ({ page }, info) => {
    await prepare(page);
    await view.open(page);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("html")).toHaveAttribute("data-text-size", "2");
    const small = await smallText(page, MIN, MIN_WITH_ICON);
    await info.attach("min-text.json", { body: JSON.stringify(small, null, 2), contentType: "application/json" });
    expect(small, `tekst poniżej ${MIN} px (${MIN_WITH_ICON} px przy ikonie)`).toEqual([]);
  });
}

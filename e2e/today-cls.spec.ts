import { expect, test } from "@playwright/test";

// 5.7 planu dopracowania: karty Dziś pojawiają się w jednym kroku i nie spychają notatek pod sobą.
// Przed poprawką suma przesunięć wynosiła 0,04 na telefonie i 0,10 na komputerze (granica „dobrze” w CLS to 0,1).

for (const [name, viewport, mobile] of [
  ["telefon", { width: 390, height: 844 }, true],
  ["komputer", { width: 1440, height: 900 }, false],
] as const) {
  test(`wejście na Dziś z danymi nie przesuwa układu — ${name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
    const page = await context.newPage();
    await page.addInitScript(() => {
      localStorage.setItem("kaczy.tour.seen.v1", "1");
      const w = window as unknown as { shifts: number };
      w.shifts = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) w.shifts += e.value;
      }).observe({ type: "layout-shift", buffered: true });
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      const now = Date.now();
      localStorage.setItem("kaczy-notes-data", JSON.stringify([1, 2, 3, 4, 5].map((i) => ({
        id: `n${i}`, title: `Notatka ${i}`, content: "- [ ] zawór\n- [ ] taśma", color: "default", pinned: false, archived: false,
        trashed: false, labels: [], reminder: i < 4 ? now + (i - 2) * 3_600_000 : null, createdAt: now, updatedAt: now,
      }))));
    });
    // Pierwsze wejście wczytuje zasiew do Yjs; mierzymy drugie, już z danymi i na wolniejszym procesorze.
    await page.goto("/dzis");
    await expect(page.getByText("Notatka 1").first()).toBeVisible();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.reload();
    await expect(page.getByText("Notatka 1").first()).toBeVisible();
    await expect(page.locator(".today-stagger .view-skeleton")).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    const shifts = await page.evaluate(() => new Promise<number>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done((window as unknown as { shifts: number }).shifts)))));
    expect(shifts, `suma przesunięć ${shifts.toFixed(3)}`).toBeLessThan(0.03);
    await context.close();
  });
}

import { test, expect, type CDPSession, type Page } from "@playwright/test";
import { SKIN_META } from "../src/lib/skinGallery";
import type { Skin } from "../src/lib/skins";
import { seedNotes } from "./helpers";

// Plan 15 stylów 8.3: klatki na emulacji Pixel 7 (procesor zdławiony ×4) dla stylów z ruchomym tłem.
// Dla każdego stylu pięć powtórzeń: 3 s spoczynku (samo tło) i trzy pociągnięcia palcem po liście; wynik to mediana.
// Punkt odniesienia: Zeszyt (bez ruchomego tła). Pomiar na żądanie:
// `PERF=1 npx playwright test e2e/skin-frames.spec.ts --project=pixel-7`.

test.skip(!process.env.PERF, "pomiar tylko na żądanie (PERF=1)");

const CPU_RATE = Number(process.env.CPU_RATE ?? 4);
const RUNS = 5;
const AMBIENT = (Object.keys(SKIN_META) as Skin[]).filter((s) => SKIN_META[s].ambient);
const NOW = new Date(2026, 11, 3, 12, 0).getTime();
const NOTES = Array.from({ length: 60 }, (_, i) => ({
  id: `f${i}`, title: `Notatka ${i}`, content: "Kilka słów, żeby kafel miał dwie, trzy linijki tekstu. ".repeat(2),
  color: i % 5 ? "default" : "yellow", pinned: false, archived: false, labels: [],
  order: i, createdAt: NOW - i * 60_000, updatedAt: NOW - i * 60_000,
}));

type Sample = { frames: number; over33: number; worst: number };

async function installProbe(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __f: { d: number[]; on: boolean; last: number } };
    w.__f = { d: [], on: false, last: 0 };
    const tick = (t: number) => {
      if (w.__f.on && w.__f.last) w.__f.d.push(t - w.__f.last);
      w.__f.last = t;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

const start = (page: Page) => page.evaluate(() => {
  const f = (window as unknown as { __f: { d: number[]; on: boolean; last: number } }).__f;
  f.d = []; f.last = 0; f.on = true;
});

const stop = (page: Page): Promise<Sample> => page.evaluate(() => {
  const f = (window as unknown as { __f: { d: number[]; on: boolean } }).__f;
  f.on = false;
  return { frames: f.d.length, over33: f.d.filter((x) => x > 34).length, worst: Math.round(Math.max(0, ...f.d)) };
});

async function swipe(cdp: CDPSession, page: Page, x: number) {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: 650 }] });
  for (let i = 1; i <= 10; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: 650 - 45 * i }] });
    await page.waitForTimeout(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

for (const skin of ["zeszyt" as Skin, ...AMBIENT]) {
  test(`klatki stylu ${skin} @mobile`, async ({ page, browserName, isMobile }, testInfo) => {
    test.skip(browserName !== "chromium" || !isMobile, "dławienie CPU i dotyk przez CDP tylko w Chromium (pixel-7)");
    test.setTimeout(240_000);
    await installProbe(page);
    await seedNotes(page, NOTES);
    await page.addInitScript((s) => localStorage.setItem("kaczy.skin.v1", JSON.stringify(s)), skin);
    await page.goto("/");
    await expect(page.locator("[data-note-id-wrap]").first()).toBeVisible();
    await page.waitForTimeout(1000);

    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_RATE });
    const vw = await page.evaluate(() => window.innerWidth);
    const idle: Sample[] = [];
    const scroll: Sample[] = [];
    for (let r = 0; r < RUNS; r++) {
      await start(page);
      await page.waitForTimeout(3000);
      idle.push(await stop(page));
      await start(page);
      for (let i = 0; i < 3; i++) { await swipe(cdp, page, vw / 2); await page.waitForTimeout(250); }
      await page.waitForTimeout(600);
      scroll.push(await stop(page));
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
    }
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });

    const sum = (xs: Sample[]) => ({
      frames: median(xs.map((x) => x.frames)), over33: median(xs.map((x) => x.over33)), worst: median(xs.map((x) => x.worst)),
    });
    const res = { skin, cpu: CPU_RATE, idle: sum(idle), scroll: sum(scroll) };
    console.log(`[klatki-styl] ${skin} CPU ×${CPU_RATE}: spoczynek ${res.idle.frames} klatek, >33 ms ${res.idle.over33}, najdłuższa ${res.idle.worst} ms; przewijanie ${res.scroll.frames} klatek, >33 ms ${res.scroll.over33}, najdłuższa ${res.scroll.worst} ms`);
    await testInfo.attach(`klatki-${skin}.json`, { body: JSON.stringify({ ...res, runs: { idle, scroll } }, null, 2), contentType: "application/json" });
    expect(res.idle.frames, "pętla rAF działała").toBeGreaterThan(10);
    if (process.env.FRAMES_STRICT) expect(res.scroll.worst, "najdłuższa klatka przy przewijaniu").toBeLessThanOrEqual(50);
  });
}

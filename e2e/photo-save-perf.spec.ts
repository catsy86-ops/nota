import { test, expect, type Page } from "@playwright/test";

// Plan Pracy R4.2: czy zapis zdjęcia blokuje (próg p75 > 1,5 s → kolejka zdjęć w tle).
// Przybliżenie laboratoryjne pomiaru B0.2: emulacja Pixel 7, procesor zdławiony ×4, zdjęcie 12 Mpx (JPEG ~3–5 MB)
// jak z aparatu telefonu, a w pamięci już `PRELOAD` zdjęć. Czas = od wyboru pliku do komunikatu „Dodano zdjęcie”,
// czyli do końca zapisu; od kolejki osobno czas pierwszej odpowiedzi (komunikat „Zapisuję…”), po którym przycisk jest wolny. Pomiar na żądanie:
// `PERF=1 npx playwright test e2e/photo-save-perf.spec.ts --project=pixel-7`.

test.skip(!process.env.PERF, "pomiar tylko na żądanie (PERF=1)");
test.setTimeout(15 * 60_000);

const CPU_RATE = Number(process.env.CPU_RATE ?? 4);
const RUNS = Number(process.env.RUNS ?? 10);
const PRELOAD = Number(process.env.PRELOAD ?? 30);

/** JPEG 4000×3000 z szumem (źle się kompresuje, jak prawdziwe zdjęcie) — robiony w przeglądarce. */
async function makePhoto(page: Page, seed: number): Promise<Buffer> {
  const b64 = await page.evaluate(async (s) => {
    const c = new OffscreenCanvas(4000, 3000);
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(4000, 3000);
    let x = s * 2654435761 >>> 0;
    for (let i = 0; i < img.data.length; i += 4) {
      x ^= x << 13; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
      const base = (i / 4) % 4000 / 16;
      img.data[i] = base + (x & 63); img.data[i + 1] = 90 + ((x >> 8) & 63); img.data[i + 2] = 60 + ((x >> 16) & 63); img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const blob = await c.convertToBlob({ type: "image/jpeg", quality: 0.92 });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }, seed);
  return Buffer.from(b64, "base64");
}

const p = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil((q / 100) * xs.length) - 1)];

test("zapis zdjęcia 12 Mpx na zdławionym telefonie (R4.2) @mobile", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kaczy.tour.seen.v1", "1");
    const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const now = new Date();
    localStorage.setItem("kaczy.study.reportNudged.v1", day(now));
    localStorage.setItem("kaczy.study.weekReportNudged.v1", day(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7))));
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("kaczy.study.v1", JSON.stringify({ site: "Lipowa 5", journal: [{ id: "a", at: Date.now() - 86_400_000, kind: "ok", topic: null, text: "Podejścia", site: "Lipowa 5", checked: [], images: [] }] }));
  });
  await page.goto("/praca");
  await page.evaluate(() => document.addEventListener("change", () => { (window as unknown as { __chg: number }).__chg = performance.now(); }, true));
  const input = page.getByTestId("site-home-photo-input");
  await expect(input).toBeAttached();
  const photos = await Promise.all([0, 1, 2].map((i) => makePhoto(page, i + 1)));

  const acks: number[] = [];
  const add = async (i: number) => {
    const t0 = Date.now();
    await input.setInputFiles({ name: `zdjecie-${i}.jpg`, mimeType: "image/jpeg", buffer: photos[i % photos.length] });
    // Od kolejki (R4.2): przycisk przyjmuje następne zdjęcie od razu, a komunikat „Zapisuję…” to pierwsza odpowiedź.
    // Czas liczony w stronie od zdarzenia `change` (bez przesyłania pliku przez Playwright), do klatki z komunikatem.
    await page.waitForFunction(() => [...document.querySelectorAll("[data-sonner-toast]")].some((t) => /^Zapisuję \d+ zdj/.test(t.textContent?.trim() ?? "")), null, { polling: "raf", timeout: 60_000 });
    acks.push(await page.evaluate(() => Math.round(performance.now() - (window as unknown as { __chg: number }).__chg)));
    await expect(page.getByText("Dodano zdjęcie do budowy „Lipowa 5”").first()).toBeVisible({ timeout: 60_000 });
    const ms = Date.now() - t0;
    await page.getByText("Dodano zdjęcie do budowy „Lipowa 5”").first().waitFor({ state: "detached", timeout: 30_000 }).catch(() => {});
    return ms;
  };

  // Zapełnienie pamięci bez dławienia (szybciej), żeby pomiar szedł na „zużytym” telefonie.
  for (let i = 0; i < PRELOAD; i++) await add(i);

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_RATE });
  const times: number[] = [];
  for (let i = 0; i < RUNS; i++) times.push(await add(PRELOAD + i));
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });

  const kb = Math.round(photos[0].length / 1024);
  console.log(`R4.2 zapis zdjęcia (${kb} KB, CPU ×${CPU_RATE}, ${PRELOAD} w pamięci, ${RUNS} prób): mediana ${p(times, 50)} ms, p75 ${p(times, 75)} ms, max ${Math.max(...times)} ms`);
  console.log(`próby: ${times.join(", ")}`);
  const a = acks.slice(PRELOAD);
  console.log(`pierwsza odpowiedź (komunikat „Zapisuję…”): mediana ${p(a, 50)} ms, p75 ${p(a, 75)} ms`);
});

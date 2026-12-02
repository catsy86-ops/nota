// Kolaż stylów do pokazania aplikacji (plan 15 stylów, 7.5): każdy styl w obu schematach na ekranie telefonu,
// z kilkoma przykładowymi notatkami, potem jeden obraz z siatką miniatur.
// Użycie: node scripts/skin-collage.mjs [adres=http://127.0.0.1:4174] [katalog=shots/collage]
// Aplikacja zbudowana i podana (`npm run build && npx vite preview --port 4174`). Ruch ograniczony — kadr stały.
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const [base = "http://127.0.0.1:4174", out = "shots/collage"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });

// Lista stylów z `skinList.ts` (bez kompilacji TS: wycięta z tablicy `SKINS`).
const skinList = readFileSync(new URL("../src/lib/skinList.ts", import.meta.url), "utf8");
const SKINS = [...skinList.match(/export const SKINS[^=]*=\s*\[([^\]]+)\]/)[1].matchAll(/"([a-z]+)"/g)].map((m) => m[1]);

const NOW = Date.now();
const NOTES = [
  ["Zakupy na budowę", "- [x] kolano 90° fi 50\n- [ ] taśma teflonowa\n- [ ] trójnik 32", "sand"],
  ["Pomysł na weekend", "Rowerem nad zalew, potem ognisko.", "mint"],
  ["Przegląd instalacji — Lipowa 5", "Ciśnienie 6 bar, próba 30 min bez spadku.", "sky"],
  ["Przeczytać", "Shape Up — rozdział o apetycie.", "default"],
  ["Urodziny Oli", "Prezent: książka i kwiaty.", "rose"],
].map(([title, content, color], i) => ({
  id: `c${i}`, title, content, color, pinned: i === 0, archived: false, labels: [], order: i,
  createdAt: NOW - i * 3_600_000, updatedAt: NOW - i * 3_600_000,
}));

const browser = await chromium.launch();
const shots = [];
for (const skin of SKINS) {
  for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: "reduce", serviceWorkers: "block" });
    const page = await ctx.newPage();
    await page.addInitScript(([s, sc, notes]) => {
      localStorage.setItem("kaczy.tour.seen.v1", "1");
      localStorage.setItem("kaczy.skin.v1", JSON.stringify(s));
      localStorage.setItem("kaczy.skinScheme.v1", JSON.stringify({ [s]: sc }));
      localStorage.setItem("kaczy-theme", sc);
      if (!localStorage.getItem("kaczy-notes-data")) localStorage.setItem("kaczy-notes-data", JSON.stringify(notes));
    }, [skin, scheme, NOTES]);
    await page.goto(base);
    await page.getByText("Zakupy na budowę").first().waitFor({ timeout: 20_000 });
    await page.waitForTimeout(600);
    const path = `${out}/${skin}-${scheme}.png`;
    await page.screenshot({ path });
    shots.push({ skin, scheme, data: readFileSync(path).toString("base64") });
    await ctx.close();
    process.stderr.write(`[kolaż] ${skin} ${scheme}\n`);
  }
}

// Siatka: wiersz na styl, jasny i ciemny obok siebie; po pięć stylów w kolumnie, trzy kolumny.
const cols = 3;
const perCol = Math.ceil(SKINS.length / cols);
const cell = (s) => `<figure><img src="data:image/png;base64,${s.data}"><figcaption>${s.skin} · ${s.scheme === "light" ? "jasny" : "ciemny"}</figcaption></figure>`;
const html = `<!doctype html><meta charset="utf-8"><style>
  body { margin: 0; padding: 24px; background: #111; font: 14px system-ui; color: #ddd; display: grid; grid-template-columns: repeat(${cols}, auto); gap: 24px; }
  .col { display: grid; grid-template-columns: repeat(2, 195px); gap: 12px; align-content: start; }
  figure { margin: 0; } img { width: 195px; height: 422px; border-radius: 12px; display: block; } figcaption { margin-top: 4px; }
</style>${Array.from({ length: cols }, (_, c) => `<div class="col">${shots.slice(c * perCol * 2, (c + 1) * perCol * 2).map(cell).join("")}</div>`).join("")}`;
const page = await browser.newPage({ viewport: { width: 1400, height: 800 } });
await page.setContent(html);
await page.screenshot({ path: `${out}/kolaz-stylow.png`, fullPage: true });
await browser.close();
console.log(`Zapisano ${shots.length} zrzutów i ${out}/kolaz-stylow.png`);

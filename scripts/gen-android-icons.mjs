#!/usr/bin/env node
// Ikona aplikacji i ekran startowy Androida z logo „N” (plan APK 2.3). Bez nowych zależności: skaluje obrazy
// w Chromium z Playwrighta. Źródła: public/pwa-512-maskable.png (pełne tło, litera w środkowych ~40%) i
// public/pwa-512.png (zaokrąglony kwadrat). Uruchomienie: node scripts/gen-android-icons.mjs
// Ikona powiadomień (`drawable/ic_stat_notki.xml`, wektor) i kolor tła są osobno — tu tylko pliki PNG.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const ROOT = resolve(import.meta.dirname, "..");
const RES = resolve(ROOT, "android/app/src/main/res");
const dataUrl = (p) => `data:image/png;base64,${readFileSync(resolve(ROOT, p)).toString("base64")}`;

const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const SPLASH = {
  "drawable": [480, 320],
  "drawable-land-mdpi": [480, 320], "drawable-land-hdpi": [800, 480], "drawable-land-xhdpi": [1280, 720],
  "drawable-land-xxhdpi": [1600, 960], "drawable-land-xxxhdpi": [1920, 1280],
  "drawable-port-mdpi": [320, 480], "drawable-port-hdpi": [480, 800], "drawable-port-xhdpi": [720, 1280],
  "drawable-port-xxhdpi": [960, 1600], "drawable-port-xxxhdpi": [1280, 1920],
};

const jobs = [];
for (const [d, k] of Object.entries(DENSITIES)) {
  const launcher = Math.round(48 * k);
  // Adaptacyjna (Android 8+, a minSdk to 26): warstwa przednia 108 dp — cały obraz maskable, litera mieści się
  // w strefie bezpiecznej 66 dp; system przycina kształt sam.
  jobs.push({ out: `mipmap-${d}/ic_launcher_foreground.png`, kind: "full", src: "maskable", w: Math.round(108 * k), h: Math.round(108 * k) });
  jobs.push({ out: `mipmap-${d}/ic_launcher.png`, kind: "full", src: "rounded", w: launcher, h: launcher });
  jobs.push({ out: `mipmap-${d}/ic_launcher_round.png`, kind: "circle", src: "maskable", w: launcher, h: launcher });
}
for (const [dir, [w, h]] of Object.entries(SPLASH)) jobs.push({ out: `${dir}/splash.png`, kind: "splash", src: "maskable", w, h });

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const result = await page.evaluate(async ({ jobs, srcs }) => {
    const load = (u) => new Promise((ok, err) => { const i = new Image(); i.onload = () => ok(i); i.onerror = err; i.src = u; });
    const imgs = { maskable: await load(srcs.maskable), rounded: await load(srcs.rounded) };
    // Kolor tła: róg obrazu maskable (ciemny) — ten sam dla tła ikony i ekranu startowego.
    const probe = document.createElement("canvas");
    probe.width = probe.height = 512;
    const pc = probe.getContext("2d");
    pc.drawImage(imgs.maskable, 0, 0);
    const [r, g, b] = pc.getImageData(4, 508, 1, 1).data;
    const bg = `#${[r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
    const files = {};
    for (const j of jobs) {
      const c = document.createElement("canvas");
      c.width = j.w; c.height = j.h;
      const x = c.getContext("2d");
      x.imageSmoothingQuality = "high";
      const img = imgs[j.src];
      if (j.kind === "full") x.drawImage(img, 0, 0, j.w, j.h);
      else if (j.kind === "circle") {
        x.beginPath(); x.arc(j.w / 2, j.h / 2, j.w / 2, 0, Math.PI * 2); x.closePath(); x.clip();
        x.drawImage(img, 0, 0, j.w, j.h);
      } else {
        // Ekran startowy: równe tło z rogu i sama litera z poświatą na środku (połowa krótszego boku). Literę
        // wycinamy jasnością — piksel jaśniejszy od tła dostaje krycie, reszta znika — bo ciepła poświata tła
        // obrazu, wygaszana gradientem, zostawiała widoczne pierścienie.
        x.fillStyle = bg; x.fillRect(0, 0, j.w, j.h);
        const s = Math.round(Math.min(j.w, j.h) * 0.5);
        const t = document.createElement("canvas");
        t.width = t.height = s;
        const tx = t.getContext("2d");
        tx.drawImage(img, 0, 0, s, s);
        const px = tx.getImageData(0, 0, s, s);
        const d = px.data;
        const base = Math.max(r, g, b);
        for (let i = 0; i < d.length; i += 4) {
          const lift = Math.max(d[i], d[i + 1], d[i + 2]) - base;
          // Do 24 poziomów ponad tło — przezroczyste (tam jest ciepła mgiełka tła); od 24 do 120 — narasta.
          const a = Math.min(1, Math.max(0, (lift - 24) / 96));
          d[i + 3] = Math.round(a * 255);
        }
        tx.putImageData(px, 0, 0);
        x.drawImage(t, Math.round((j.w - s) / 2), Math.round((j.h - s) / 2));
      }
      files[j.out] = c.toDataURL("image/png").split(",")[1];
    }
    return { bg, files };
  }, { jobs, srcs: { maskable: dataUrl("public/pwa-512-maskable.png"), rounded: dataUrl("public/pwa-512.png") } });

  for (const [out, b64] of Object.entries(result.files)) writeFileSync(resolve(RES, out), Buffer.from(b64, "base64"));
  console.log(`Zapisano ${Object.keys(result.files).length} plików; kolor tła z ikony: ${result.bg}`);
} finally {
  await browser.close();
}

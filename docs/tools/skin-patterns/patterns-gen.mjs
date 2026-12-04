// Generator wzorów tła pięciu stylów z planu 15 stylów (docs-zrobione/plan-motywy-15-2026-12-01.md).
// Wypisuje adresy `data:image/svg+xml` do wklejenia w `src/styles/skins/<id>.css`. Wzory są bezszwowe:
// linie przecinające krawędź kafla mają ten sam przebieg po obu stronach (okres = szerokość kafla),
// a siatki (kaustyki, witraż) zawijają punkty na krawędziach. Losowość z ziarnem — wynik jest powtarzalny.
// Użycie: node docs/tools/skin-patterns/patterns-gen.mjs [warstwice|glebia|witraz|platki] [kolor…]

const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const r1 = (n) => Math.round(n * 10) / 10;
// Minimalne kodowanie (tylko znaki, które psują adres w CSS) — o ok. 40% krócej niż `encodeURIComponent`.
const uri = (svg) => `url("data:image/svg+xml,${svg.replace(/%/g, "%25").replace(/#/g, "%23").replace(/</g, "%3C").replace(/>/g, "%3E").replace(/"/g, "'")}")`;

/** Warstwice: trzy pofalowane linie przez cały kafel (okres = szerokość) i „wzgórze” z czterech pętli; co piąta grubsza. */
function warstwice(stroke, opacity) {
  const W = 480, H = 480;
  const lines = [];
  const wave = (y0, a, phase, k = 1) => {
    const pts = [];
    for (let i = 0; i <= 32; i++) {
      const x = (i / 32) * W;
      const t = (2 * Math.PI * k * x) / W + phase;
      pts.push([x, y0 + a * Math.sin(t) + (a / 3) * Math.sin(2 * t + 1.3)]);
    }
    return "M" + pts.map(([x, y]) => `${r1(x)} ${r1(y)}`).join("L");
  };
  lines.push([wave(50, 16, 0.4), 1]);
  lines.push([wave(210, 26, 2.1), 1.8]);
  lines.push([wave(400, 14, 4.0, 2), 1]);
  const rnd = seeded(7);
  const loops = [];
  // Zamknięta gładka krzywa: kwadratowe łuki przez środki boków wielokąta (wierzchołki są punktami kontrolnymi).
  const smooth = (pts) => {
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const m0 = mid(pts[pts.length - 1], pts[0]);
    let d = `M${r1(m0[0])} ${r1(m0[1])}`;
    pts.forEach((pt, i) => { const m = mid(pt, pts[(i + 1) % pts.length]); d += `Q${r1(pt[0])} ${r1(pt[1])} ${r1(m[0])} ${r1(m[1])}`; });
    return d + "Z";
  };
  for (const [cx, cy, rx0, ry0, count] of [[330, 300, 80, 50, 4], [110, 130, 56, 36, 3]]) {
    for (let k = 0; k < count; k++) {
      const pts = [];
      const rx = rx0 - k * (rx0 / (count + 0.5)), ry = ry0 - k * (ry0 / (count + 0.5));
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * 2 * Math.PI;
        const j = 1 + (rnd() - 0.5) * 0.22;
        pts.push([cx + Math.cos(a) * rx * j, cy + Math.sin(a) * ry * j]);
      }
      loops.push([smooth(pts), k === 0 ? 1.8 : 1]);
    }
  }  const paths = [...lines, ...loops].map(([d, w]) => `<path d='${d}' stroke-width='${w}'/>`).join("");
  return uri(`<svg xmlns='http://www.w3.org/2000/svg' width='${W}' height='${H}'><g fill='none' stroke='${stroke}' stroke-opacity='${opacity}' stroke-linejoin='round'>${paths}</g></svg>`);
}

/** Liczba z [0, 1) zależna tylko od komórki po zawinięciu — kopia komórki na drugiej krawędzi kafla dostaje to samo. */
const cellRand = (n, i, j, k, seed) => {
  const wi = ((i % n) + n) % n, wj = ((j % n) + n) % n;
  let h = (wi * 73856093) ^ (wj * 19349663) ^ (k * 83492791) ^ (seed * 2654435761);
  h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Siatka punktów z drganiem, zawinięta na krawędziach (punkt w kolumnie n = punkt w kolumnie 0 przesunięty o W). */
function jitterGrid(n, size, jitter, seed) {
  const cell = size / n;
  return (i, j) => [i * cell + cell / 2 + (cellRand(n, i, j, 1, seed) - 0.5) * jitter, j * cell + cell / 2 + (cellRand(n, i, j, 2, seed) - 0.5) * jitter];
}

/** Kaustyki: wygięte krzywe między sąsiednimi punktami siatki, różnej grubości, lekko rozmyte — jak światło na dnie. */
function glebia(stroke, opacity, size, seed) {
  const n = 6;
  const p = jitterGrid(n, size, size / n * 0.75, seed);
  const d = [[], [], []];
  for (let i = -1; i <= n; i++) for (let j = -1; j <= n; j++) {
    [[1, 0], [0, 1]].forEach(([di, dj], k) => {
      const [x1, y1] = p(i, j), [x2, y2] = p(i + di, j + dj);
      const bend = (cellRand(n, i, j, 10 + k, seed) - 0.5) * 22;
      const mx = (x1 + x2) / 2 - (y2 - y1) / 40 * bend, my = (y1 + y2) / 2 + (x2 - x1) / 40 * bend;
      d[Math.floor(cellRand(n, i, j, 20 + k, seed) * 3)].push(`M${r1(x1)} ${r1(y1)}Q${r1(mx)} ${r1(my)} ${r1(x2)} ${r1(y2)}`);
    });
  }
  const widths = [0.9, 1.5, 2.3];
  const paths = d.map((list, w) => `<path d='${list.join("")}' stroke-width='${widths[w]}'/>`).join("");
  return uri(`<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'><filter id='b'><feGaussianBlur stdDeviation='0.7'/></filter><g fill='none' stroke='${stroke}' stroke-opacity='${opacity}' stroke-linecap='round' filter='url(#b)'>${paths}</g></svg>`);
}

/** Witraż: zniekształcone czworokąty (część przecięta na trójkąty) w kolorach szkieł, z ołowianymi szprosami. */
function witraz(lead, glass, glassOpacity, size, seed) {
  const n = 4;
  const p = jitterGrid(n, size, size / n * 0.55, seed);
  const shapes = [];
  for (let i = -1; i < n; i++) for (let j = -1; j < n; j++) {
    const a = p(i, j), b = p(i + 1, j), c = p(i + 1, j + 1), dd = p(i, j + 1);
    const pick = (k) => glass[Math.floor(cellRand(n, i, j, k, seed) * glass.length)];
    const poly = (pts, fill) => `<path d='M${pts.map(([x, y]) => `${r1(x)} ${r1(y)}`).join("L")}Z' fill='${fill}'/>`;
    if (cellRand(n, i, j, 3, seed) < 0.4) shapes.push(poly([a, b, c], pick(4)), poly([a, c, dd], pick(5)));
    else shapes.push(poly([a, b, c, dd], pick(4)));
  }
  return uri(`<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'><g fill-opacity='${glassOpacity}' stroke='${lead}' stroke-width='2.5' stroke-linejoin='round'>${shapes.join("")}</g></svg>`);
}
/** Płatki wiśni rozsiane po kaflu: małe elipsy w różnych obrotach. */
function platki(fill, opacity, size, seed) {
  const rnd = seeded(seed);
  const e = [];
  for (let k = 0; k < 9; k++) {
    const x = r1(rnd() * size), y = r1(rnd() * size), rot = Math.round(rnd() * 180), s = r1(3 + rnd() * 3);
    e.push(`<ellipse cx='${x}' cy='${y}' rx='${s}' ry='${r1(s * 0.55)}' transform='rotate(${rot} ${x} ${y})'/>`);
  }
  return uri(`<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'><g fill='${fill}' fill-opacity='${opacity}'>${e.join("")}</g></svg>`);
}

/** Ziarno papieru akwarelowego: szum (`stitchTiles` — bez szwów na krawędzi kafla) jako jednolity kolor o zmiennej krycie. */
function grain(color, opacity, size) {
  // Kolor wpisany w macierz (kanały RGB stałe), krycie z szumu — `fill` prostokąta filtr i tak zastępuje.
  const [r, g, b] = [1, 3, 5].map((i) => (parseInt(color.slice(i, i + 2), 16) / 255).toFixed(2));
  return uri(`<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'><filter id='g'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 0 0 0 1.6 -0.55'/></filter><rect width='100%' height='100%' opacity='${opacity}' filter='url(#g)'/></svg>`);
}

/** Gałąź wiśni w lewym górnym rogu (jeden obraz, bez powtarzania): konar z dwoma odgałęzieniami i kwiaty z 5 płatków. */
function galaz(bark, petal, center) {
  const flower = (cx, cy, r, rot) => {
    const ps = [];
    for (let k = 0; k < 5; k++) {
      const a = (rot + k * 72) * Math.PI / 180;
      ps.push(`<ellipse cx='${r1(cx + Math.cos(a) * r)}' cy='${r1(cy + Math.sin(a) * r)}' rx='${r1(r * 0.95)}' ry='${r1(r * 0.7)}' transform='rotate(${rot + k * 72} ${r1(cx + Math.cos(a) * r)} ${r1(cy + Math.sin(a) * r)})'/>`);
    }
    return `<g fill='${petal}'>${ps.join("")}</g><circle cx='${cx}' cy='${cy}' r='${r1(r * 0.45)}' fill='${center}'/>`;
  };
  const branch = `<path d='M-10 70C60 60 110 96 170 88S250 40 330 58' stroke='${bark}' stroke-width='7' fill='none' stroke-linecap='round'/>`
    + `<path d='M120 92C138 120 150 140 176 150M210 72C222 40 246 26 270 20M70 66C80 40 96 30 112 24' stroke='${bark}' stroke-width='3.5' fill='none' stroke-linecap='round'/>`;
  const flowers = [[176, 150, 9, 10], [270, 20, 8, 40], [112, 24, 7, 0], [300, 60, 9, 20], [150, 84, 6, 50], [40, 66, 7, 30], [232, 54, 6, 70]]
    .map(([x, y, r, rot]) => flower(x, y, r, rot)).join("");
  return uri(`<svg xmlns='http://www.w3.org/2000/svg' width='360' height='190'>${branch}${flowers}</svg>`);
}

const [what = "all"] = process.argv.slice(2);
const out = {
  warstwiceLight: warstwice("#7d8a48", 0.42),
  warstwiceDark: warstwice("#8a9a6a", 0.22),
  glebiaA: glebia("#9ff5e6", 0.2, 260, 11),
  glebiaB: glebia("#c4fff4", 0.12, 380, 23),
  glebiaLightA: glebia("#0e6f73", 0.12, 260, 11),
  glebiaLightB: glebia("#0e6f73", 0.08, 380, 23),
  witrazDark: witraz("#0e0e12", ["#2f55c7", "#b8233f", "#1f8a5b", "#e3a21a", "#6b3fa0", "#e8e4da"], 0.11, 300, 5),
  witrazLight: witraz("#3a3a44", ["#2f55c7", "#b8233f", "#1f8a5b", "#e3a21a", "#6b3fa0", "#ffffff"], 0.12, 300, 5),
  akwarelaGrain: grain("#5b6470", 0.35, 180),
  akwarelaGrainDark: grain("#c9d2dc", 0.14, 180),
  galaz: galaz("#3a3135", "#f4b8c8", "#a1214a"),
  galazDark: galaz("#5a4a58", "#c98aa0", "#f2a6ba"),
  platki: platki("#e88aa6", 0.2, 260, 3),
  platkiDark: platki("#f2a6ba", 0.12, 260, 3),
};
for (const [k, v] of Object.entries(out)) if (what === "all" || k.startsWith(what)) console.log(`/* ${k} */\n${v}\n`);

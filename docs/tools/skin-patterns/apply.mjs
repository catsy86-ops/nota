// Podmienia wzory SVG w `src/styles/skins/<id>.css` na świeżo wygenerowane przez `patterns-gen.mjs`.
// Każdy wzór w CSS rozpoznajemy po kolorze i szerokości kafla (bez znaczników w CSS), więc po zmianie parametrów
// w generatorze wystarczy: node docs/tools/skin-patterns/apply.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const out = execFileSync("node", ["docs/tools/skin-patterns/patterns-gen.mjs"], { encoding: "utf8" });
const fresh = {};
for (const m of out.matchAll(/\/\* (\w+) \*\/\n(url\("[^\n]*"\))/g)) fresh[m[1]] = m[2];

/** Rozpoznanie wzoru: plik stylu, znak koloru (zakodowany `#` = %23) i opcjonalnie szerokość kafla. */
const SIGNS = [
  ["warstwice", "warstwiceLight", "%237d8a48"],
  ["warstwice", "warstwiceDark", "%238a9a6a"],
  ["wisnia", "galaz", "%233a3135"],
  ["wisnia", "galazDark", "%235a4a58"],
  ["wisnia", "platki", "%23e88aa6"],
  ["wisnia", "platkiDark", "%23f2a6ba"],
  ["glebia", "glebiaA", "%239ff5e6"],
  ["glebia", "glebiaB", "%23c4fff4"],
  ["glebia", "glebiaLightA", "%230e6f73", "width='260'"],
  ["glebia", "glebiaLightB", "%230e6f73", "width='380'"],
  ["witraz", "witrazDark", "%230e0e12"],
  ["witraz", "witrazLight", "%233a3a44"],
  ["akwarela", "akwarelaGrain", "values='0 0 0 0 0.3"],
  ["akwarela", "akwarelaGrainDark", "values='0 0 0 0 0.7"],
];

for (const id of ["warstwice", "akwarela", "wisnia", "glebia", "witraz"]) {
  const file = `src/styles/skins/${id}.css`;
  let css = readFileSync(file, "utf8");
  let n = 0;
  css = css.replace(/url\("data:image\/svg\+xml,[^"]*"\)/g, (old) => {
    const hit = SIGNS.find(([skin, , color, extra]) => skin === id && old.includes(color) && (!extra || old.includes(extra)));
    if (!hit) throw new Error(`Nierozpoznany wzór w ${file}: ${old.slice(0, 120)}`);
    n++;
    return fresh[hit[1]];
  });
  writeFileSync(file, css);
  console.log(`${file}: ${n} wzorów`);
}

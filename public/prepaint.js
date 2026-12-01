/* Styl i jasność przed pierwszym malowaniem (plan motywów 2026-10-30, 0.5). Bez tego karta mignie jasnym
   Zeszytem, zanim moduł JS ustawi `data-skin`. Ta sama decyzja co `resolveDark` w src/hooks/useTheme.ts,
   kolory paska z src/lib/skinList.ts — zgodność pilnuje src/lib/prepaint.test.ts. Harmonogram „Styl na noc”
   dochodzi dopiero w JS. Jasność „Według pory” (`time`, Q3.3): godziny z src/lib/themeHours.ts. */
(function () {
  try {
    var S = { zeszyt: [null, "#f0b429", "#15110e"], plan: ["dark", "#10304f", "#eef4fa"], neon: ["dark", "#130a1b", "#f5f0f5"],
      zorza: ["dark", "#060a17", "#f6f0f6"], miedz: ["light", "#ae5a28", "#26221f"], matrix: ["dark", "#020a03", "#eef7ee"],
      hydraulika: ["dark", "#0b1e2b", "#f2f6f9"], odblask: ["light", "#e1f23a", "#1a1a1a"], kafle: ["light", "#f4f6f9", "#2b2e33"],
      tablica: ["dark", "#2f4a3c", "#eef8f3"], warstwice: ["light", "#eceee2", "#141d27"], akwarela: ["light", "#eef1f2", "#1a1f25"],
      wisnia: ["light", "#f6eef0", "#18121f"], glebia: ["dark", "#04161f", "#e6f4f2"], witraz: ["dark", "#1b1b21", "#f3f4f8"] };
    var ls = window.localStorage, sys = window.matchMedia("(prefers-color-scheme: dark)").matches;
    var skin = JSON.parse(ls.getItem("kaczy.skin.v1") || "null");
    if (!Object.prototype.hasOwnProperty.call(S, skin)) skin = "zeszyt";
    var pref;
    if (skin === "zeszyt") pref = ls.getItem("kaczy-theme");
    else { var map = JSON.parse(ls.getItem("kaczy.skinScheme.v1") || "{}") || {}; pref = map[skin] || S[skin][0]; }
    var dark;
    if (pref === "time") {
      var h = JSON.parse(ls.getItem("kaczy.themeHours.v1") || "null") || {};
      var hm = function (v, d) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5)) : d; };
      var a = hm(h.to, 19 * 60), b = hm(h.from, 7 * 60), d = new Date(), t = d.getHours() * 60 + d.getMinutes();
      dark = a !== b && (a < b ? t >= a && t < b : t >= a || t < b);
    } else dark = pref === "dark" || (pref !== "light" && sys);
    var root = document.documentElement;
    root.dataset.skin = skin;
    root.classList.toggle("dark", dark);
    root.style.colorScheme = dark ? "dark" : "light";
    var color = skin === "zeszyt" ? (dark ? S.zeszyt[2] : S.zeszyt[1]) : (dark === (S[skin][0] === "dark") ? S[skin][1] : S[skin][2]);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", color);
  } catch (e) { /* prywatne okno albo zepsuty zapis — JS ustawi wygląd po starcie */ }
})();

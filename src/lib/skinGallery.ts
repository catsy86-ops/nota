import type { Skin } from "@/lib/skins";

// Opisy i miniatury stylów — tylko dla galerii w Ustawieniach (leniwa paczka), żeby nie
// obciążać wejściowego JS. Schemat i kolor paska stanu są w `skins.ts`.
interface SkinMeta {
  label: string;
  /** Jedno zdanie w galerii: skąd ten wygląd. */
  blurb: string;
  /** Kolory miniatury w galerii (bez wczytywania tokenów). */
  preview: { bg: string; card: string; ink: string; accent: string; muted: string };
  /** Krój nagłówków — miniatura pokazuje „Aa” tym krojem. */
  font: string;
  /** Tło stale się rusza (deszcz, zorza, woda) — znaczek „Ruchome tło” w galerii. */
  ambient?: boolean;
}

export const SKIN_META: Record<Skin, SkinMeta> = {
  zeszyt: {
    label: "Zeszyt",
    blurb: "Kratka, bursztyn i niebieski długopis.",
    preview: { bg: "#fbfaf4", card: "#ffffff", ink: "#1c2230", accent: "#e08a10", muted: "#dfe6f0" },
    font: "'Plus Jakarta Sans Variable', sans-serif",
  },
  plan: {
    label: "Plan",
    blurb: "Rysunek techniczny: biała linia na granacie.",
    preview: { bg: "#10304f", card: "#163a5f", ink: "#eaf4fc", accent: "#6cd3fb", muted: "#5b84ab" },
    font: "'Barlow Condensed', sans-serif",
  },
  neon: {
    label: "Neon",
    blurb: "Po fajrancie: róż i błękit szklanych rurek.",
    preview: { bg: "#130a1b", card: "#1f1229", ink: "#f8ecff", accent: "#ff47d1", muted: "#3ef0ff" },
    font: "'Unbounded Variable', sans-serif",
  },
  zorza: {
    label: "Zorza",
    blurb: "Nocne niebo, gwiazdy i falująca zorza.",
    preview: { bg: "#060a17", card: "#111a2e", ink: "#eef4fb", accent: "#3cf5a6", muted: "#9b7bff" },
    font: "'Fraunces Variable', serif",
    ambient: true,
  },
  miedz: {
    label: "Beton i patyna",
    blurb: "Szalunkowy beton i zielona patyna na miedzi.",
    preview: { bg: "#e6e3df", card: "#fcfbf9", ink: "#24201d", accent: "#ae5a28", muted: "#2f7a83" },
    font: "'Bricolage Grotesque Variable', sans-serif",
  },
  matrix: {
    label: "Matryca",
    blurb: "Zielony deszcz znaków na czarnym tle, jak w terminalu.",
    preview: { bg: "#020a03", card: "#06140a", ink: "#b8ffc9", accent: "#00ff41", muted: "#1d6b2e" },
    font: "'JetBrains Mono Variable', monospace",
    ambient: true,
  },
  hydraulika: {
    label: "Hydraulika",
    blurb: "Miedziane rury, płynąca woda i bąbelki w instalacji.",
    preview: { bg: "#0b1e2b", card: "#12293a", ink: "#e6f4fa", accent: "#d08a4e", muted: "#4fc3f7" },
    font: "'Barlow Condensed', sans-serif",
    ambient: true,
  },
  odblask: {
    label: "Odblask",
    blurb: "Kamizelka w słońcu: czarny tekst na fluo, bez ruchu.",
    preview: { bg: "#e1f23a", card: "#ffffff", ink: "#161616", accent: "#1c1c1c", muted: "#4d4d4d" },
    font: "'Barlow Condensed', sans-serif",
  },
  kafle: {
    label: "Kafle",
    blurb: "Białe płytki, szara fuga i kobaltowy akcent.",
    preview: { bg: "#f4f6f9", card: "#ffffff", ink: "#1f2633", accent: "#2448b8", muted: "#cfd6de" },
    font: "'Nunito Variable', sans-serif",
  },
  tablica: {
    label: "Tablica",
    blurb: "Zielona tablica i kreda; w dzień biała z markerami.",
    preview: { bg: "#2f4a3c", card: "#3b5a4a", ink: "#f2f0e6", accent: "#ffd166", muted: "#6f9a84" },
    font: "'Lexend Variable', sans-serif",
  },
  warstwice: {
    label: "Warstwice",
    blurb: "Mapa terenu: warstwice, błękit cieku i granica działki.",
    preview: { bg: "#eceee2", card: "#fbfbf5", ink: "#23271c", accent: "#2f6db0", muted: "#9aa36b" },
    font: "'Manrope Variable', sans-serif",
  },
  akwarela: {
    label: "Akwarela",
    blurb: "Papier akwarelowy; zapis rozlewa plamę farby.",
    preview: { bg: "#eef1f2", card: "#fbfcfc", ink: "#232a3a", accent: "#2c4fa6", muted: "#5a7d2b" },
    font: "'Literata Variable', serif",
  },
  wisnia: {
    label: "Wiśnia",
    blurb: "Kwitnąca gałąź i płatki, które powoli opadają.",
    preview: { bg: "#f6eef0", card: "#fdfafb", ink: "#3a3135", accent: "#a1214a", muted: "#f2a6ba" },
    font: "'Fraunces Variable', serif",
    ambient: true,
  },
  glebia: {
    label: "Głębia",
    blurb: "Światło w toni oceanu i świecący plankton.",
    preview: { bg: "#04161f", card: "#0c2430", ink: "#e3f6f2", accent: "#46eed2", muted: "#ff7d5c" },
    font: "'Unbounded Variable', sans-serif",
    ambient: true,
  },
  witraz: {
    label: "Witraż",
    blurb: "Ołów i kolorowe szkło; każdy dział ma swoją barwę.",
    preview: { bg: "#1b1b21", card: "#26262e", ink: "#e8e4da", accent: "#e3a21a", muted: "#2f55c7" },
    font: "'Fraunces Variable', serif",
    ambient: true,
  },
};

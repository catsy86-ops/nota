/**
 * Lista stylów i ich schematy — jedyne źródło dla aplikacji (`skins.ts` reeksportuje) i testów
 * (`e2e/a11y.spec.ts`, `e2e/visual.spec.ts`, `skinContrast.test.ts`, `skinContract.test.ts`).
 * Bez importów, żeby Playwright mógł ją wczytać bez aliasu `@/` (plan motywów 0.3).
 */
export type Skin = "zeszyt" | "plan" | "neon" | "zorza" | "miedz" | "matrix" | "hydraulika" | "odblask" | "kafle" | "tablica"
  | "warstwice" | "akwarela" | "wisnia" | "glebia" | "witraz";

export const SKINS: readonly Skin[] = ["zeszyt", "plan", "neon", "zorza", "miedz", "matrix", "hydraulika", "odblask", "kafle", "tablica",
  "warstwice", "akwarela", "wisnia", "glebia", "witraz"];

/**
 * Schemat, w którym styl powstał — domyślny, dopóki użytkownik nie wybierze innego (od planu motywów 4.1
 * każdy styl ma oba schematy; wybór w `skinScheme.ts`). `null` = Zeszyt, który słucha wspólnego przełącznika.
 */
export const SKIN_SCHEME: Record<Skin, "light" | "dark" | null> = {
  zeszyt: null,
  plan: "dark",
  neon: "dark",
  zorza: "dark",
  miedz: "light",
  matrix: "dark",
  hydraulika: "dark",
  odblask: "light",
  kafle: "light",
  tablica: "dark",
  warstwice: "light",
  akwarela: "light",
  wisnia: "light",
  glebia: "dark",
  witraz: "dark",
};

/** Kolor paska stanu / okna PWA. Opisy i miniatury galerii: `skinGallery.ts` (tylko Ustawienia). */
export const SKIN_THEME_COLOR: Record<Skin, string> = {
  zeszyt: "#f0b429",
  plan: "#10304f",
  neon: "#130a1b",
  zorza: "#060a17",
  miedz: "#ae5a28",
  matrix: "#020a03",
  hydraulika: "#0b1e2b",
  odblask: "#e1f23a",
  kafle: "#f4f6f9",
  tablica: "#2f4a3c",
  warstwice: "#eceee2",
  akwarela: "#eef1f2",
  wisnia: "#f6eef0",
  glebia: "#04161f",
  witraz: "#1b1b21",
};

/**
 * Ikona karty (favicon) w barwach stylu (plan motywów 2.6): tło i litera monogramu „N”.
 * Zeszyt zostaje przy `public/favicon.png` (znak marki); ikona PWA na ekranie głównym jest jedna.
 */
export const SKIN_ICON: Record<Exclude<Skin, "zeszyt">, { bg: string; fg: string }> = {
  plan: { bg: "#10304f", fg: "#6cd3fb" },
  neon: { bg: "#130a1b", fg: "#ff47d1" },
  zorza: { bg: "#060a17", fg: "#3cf5a6" },
  miedz: { bg: "#ae5a28", fg: "#fcfbf9" },
  matrix: { bg: "#020a03", fg: "#00ff41" },
  hydraulika: { bg: "#0b1e2b", fg: "#d08a4e" },
  odblask: { bg: "#e1f23a", fg: "#161616" },
  kafle: { bg: "#f4f6f9", fg: "#2448b8" },
  tablica: { bg: "#2f4a3c", fg: "#f2f0e6" },
  warstwice: { bg: "#eceee2", fg: "#2f6db0" },
  akwarela: { bg: "#eef1f2", fg: "#2c4fa6" },
  wisnia: { bg: "#f6eef0", fg: "#a1214a" },
  glebia: { bg: "#04161f", fg: "#46eed2" },
  witraz: { bg: "#1b1b21", fg: "#e3a21a" },
};

/** Kolor paska stanu w drugim schemacie stylu (plan motywów 4.1) — tło jasnego albo ciemnego wariantu. */
export const SKIN_THEME_COLOR_ALT: Record<Exclude<Skin, "zeszyt">, string> = {
  plan: "#eef4fa",
  neon: "#f5f0f5",
  zorza: "#f6f0f6",
  miedz: "#26221f",
  matrix: "#eef7ee",
  hydraulika: "#f2f6f9",
  odblask: "#1a1a1a",
  kafle: "#2b2e33",
  tablica: "#eef8f3",
  warstwice: "#141d27",
  akwarela: "#1a1f25",
  wisnia: "#18121f",
  glebia: "#e6f4f2",
  witraz: "#f3f4f8",
};

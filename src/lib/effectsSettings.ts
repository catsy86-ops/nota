import { POWLOKA } from "@/lib/storage/names";
import { createPersistedStore } from "@/lib/persistedStore";

export type EffectKey =
  | "confetti"
  | "sparkle"
  | "emojiShower"
  | "fireworks"
  | "hearts"
  | "bubbles"
  | "rainbow"
  | "seasonalTheme"
  | "dailyQuote"
  | "cardTilt"
  | "badgeStamp"
  | "doneReward"
  | "themeFade"
  | "haptics";


type EffectsSettings = Record<EffectKey, boolean>;

const DEFAULTS: EffectsSettings = {
  // Zostają dwa: przywrócenie z kosza i zamknięty dzień. Reszta konkuruje z treścią,
  // więc jest wyłączona domyślnie (wybór użytkownika jest zachowany).
  confetti: true,
  sparkle: false,
  emojiShower: false,
  fireworks: false,
  hearts: false,
  bubbles: false,
  rainbow: false,
  seasonalTheme: false,
  dailyQuote: false,
  // Sprężyny na każdym kaflu kosztują render, a nic nie mówią.
  cardTilt: false,
  badgeStamp: false,
  doneReward: true,
  themeFade: true,
  haptics: true,
};

/** Wartości, które przy pierwszym starcie tej wersji wyłączamy także u osób z już zapisanymi ustawieniami. */
const DEFAULTS_V2_OFF: EffectKey[] = ["sparkle", "emojiShower", "fireworks", "hearts", "bubbles", "rainbow", "seasonalTheme", "dailyQuote", "badgeStamp"];
const MIGRATION_FLAG = POWLOKA.effectsSettingsDefaults2;

const store = createPersistedStore<EffectsSettings>(POWLOKA.effectsSettings, DEFAULTS, {
  merge: (defaults, stored) =>
    stored !== null && typeof stored === "object" && !Array.isArray(stored) ? { ...defaults, ...stored } : defaults,
});

// Jednorazowo: nowe domyślne wartości nie docierają do już zapisanych ustawień, więc wyłączamy je raz.
try {
  if (localStorage.getItem(MIGRATION_FLAG) !== "1") {
    const current = store.get();
    const next = { ...current };
    for (const key of DEFAULTS_V2_OFF) next[key] = false;
    store.set(next);
    localStorage.setItem(MIGRATION_FLAG, "1");
  }
} catch {
  // Bez localStorage zostają domyślne wartości z DEFAULTS.
}

export function isEffectEnabled(key: EffectKey): boolean {
  return store.get()[key] !== false;
}

export function setEffectEnabled(key: EffectKey, enabled: boolean) {
  store.set({ ...store.get(), [key]: enabled });
}

export function useEffectsSettings(): EffectsSettings {
  return store.use();
}

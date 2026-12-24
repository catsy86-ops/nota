type Effects = typeof import("./celebrateEffects");

/**
 * Wejście do efektów cząsteczkowych. Same efekty (`celebrateEffects.ts`) i canvas-confetti pobierają się przy pierwszym
 * użyciu, poza paczką startową. Efekt to ozdoba: gdy paczki nie da się pobrać, nic się nie dzieje.
 */
const later = <K extends keyof Effects>(name: K) => (...args: Parameters<Effects[K]>): void => {
  void import("./celebrateEffects").then((m) => (m[name] as (...a: Parameters<Effects[K]>) => void)(...args)).catch(() => {});
};

export const celebrate = later("celebrate");
export const sparkle = later("sparkle");
export const emojiShower = later("emojiShower");
export const fireworks = later("fireworks");
export const hearts = later("hearts");
export const bubbles = later("bubbles");
export const rainbow = later("rainbow");
export const dayDoneReward = later("dayDoneReward");
/** Pokaz po kodzie Konami: wszystkie efekty naraz, ok. 3 s. */
export const megaCelebrate = later("megaCelebrate");

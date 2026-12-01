import type { EffectKey } from "@/lib/effectsSettings";

// Osobno od `effectsSettings.ts`, żeby nazwy, opisy i emoji nie trafiały do paczki startowej (czytają je tylko Ustawienia),
// tak jak `accentMeta.ts`. Budżet wejściowego JS: `e2e/bundle.spec.ts`.
export const EFFECT_LABELS: Record<EffectKey, { label: string; description: string; emoji: string }> = {
  confetti: { label: "Konfetti", description: "Wystrzał przy przywracaniu z kosza", emoji: "🎉" },
  sparkle: { label: "Iskierki", description: "Subtelny błysk przy przypinaniu", emoji: "✨" },
  emojiShower: { label: "Deszcz emoji", description: "Po ukończeniu całej listy zadań", emoji: "🥳" },
  fireworks: { label: "Fajerwerki", description: "Easter egg po 3 kliknięciach w logo", emoji: "🎆" },
  hearts: { label: "Serduszka", description: "Lecące serca przy ulubionych akcjach", emoji: "❤️" },
  bubbles: { label: "Bąbelki", description: "Delikatne bąbelki unoszące się w górę", emoji: "🫧" },
  rainbow: { label: "Tęcza", description: "Kolorowy łuk po większych osiągnięciach", emoji: "🌈" },
  seasonalTheme: { label: "Motyw sezonowy", description: "Akcenty dopasowane do pory roku", emoji: "🍂" },
  dailyQuote: { label: "Cytat dnia", description: "Inspiracja na górze ekranu", emoji: "💭" },
  cardTilt: { label: "Przechył kafli", description: "Kafel lekko przechyla się za kursorem", emoji: "🃏" },
  badgeStamp: { label: "Pieczątka odznaki", description: "Pieczątka z błyskiem po zdobyciu odznaki", emoji: "🏅" },
  doneReward: { label: "Dzień zamknięty", description: "Drobna nagroda, gdy zrobisz wszystkie zadania na dziś", emoji: "✅" },
  themeFade: { label: "Płynna zmiana motywu", description: "Łagodne przejście jasny/ciemny", emoji: "🌓" },
  haptics: { label: "Wibracje na telefonie", description: "Krótkie drgnięcie przy przypięciu, odhaczeniu, przeciąganiu i zapisie", emoji: "📳" },
};

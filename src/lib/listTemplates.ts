import type { ChecklistItem, NoteColor } from "@/lib/types/note";

/**
 * Szablony list codziennych (NN-2 planu ostatecznego): jedno źródło dla menu „Listy” w szablonach
 * (lista zadań z działami jako pozycjami głównymi i produktami jako podzadaniami) i dla menu „/”
 * (te same działy jako Markdown z `- [ ]`). Lista bez działów ma jedną sekcję bez nazwy.
 */
export interface ListSection {
  /** Nazwa działu; pusta = pozycje bez nagłówka. */
  name: string;
  items: readonly string[];
}

export interface ListTemplate {
  id: string;
  emoji: string;
  label: string;
  color: NoteColor;
  labels: readonly string[];
  sections: readonly ListSection[];
}

export const LIST_TEMPLATES: readonly ListTemplate[] = [
  {
    id: "shopping", emoji: "🛒", label: "Zakupy", color: "mint", labels: ["zakupy"],
    sections: [
      { name: "Warzywa i owoce", items: ["pomidory", "ziemniaki", "jabłka"] },
      { name: "Pieczywo", items: ["chleb"] },
      { name: "Nabiał", items: ["mleko", "masło", "jajka"] },
      { name: "Mięso i ryby", items: ["kurczak"] },
      { name: "Chemia", items: ["płyn do naczyń", "papier toaletowy"] },
    ],
  },
  {
    id: "packing", emoji: "🧳", label: "Do spakowania", color: "sky", labels: ["wyjazd"],
    sections: [
      { name: "Dokumenty", items: ["dowód", "karta", "bilety"] },
      { name: "Ubrania", items: ["bielizna", "skarpety", "kurtka"] },
      { name: "Kosmetyki", items: ["szczoteczka", "pasta", "leki"] },
      { name: "Elektronika", items: ["telefon", "ładowarka", "słuchawki"] },
    ],
  },
  {
    id: "cleaning", emoji: "🧽", label: "Sprzątanie", color: "sage", labels: ["dom"],
    sections: [
      { name: "Kuchnia", items: ["zmywarka", "blaty", "lodówka"] },
      { name: "Łazienka", items: ["umywalka", "prysznic", "lustro"] },
      { name: "Pokoje", items: ["odkurzanie", "kurze", "pościel"] },
    ],
  },
  {
    id: "home", emoji: "🏠", label: "Do zrobienia w domu", color: "sand", labels: ["dom"],
    sections: [{ name: "", items: ["Naprawić…", "Kupić…", "Zadzwonić…"] }],
  },
  {
    id: "gifts", emoji: "🎁", label: "Prezenty", color: "rose", labels: ["prezenty"],
    sections: [{ name: "", items: ["Osoba — pomysł", "Osoba — pomysł"] }],
  },
  {
    id: "meds", emoji: "💊", label: "Lista leków", color: "lavender", labels: ["zdrowie"],
    sections: [{ name: "", items: ["Nazwa — dawka — rano", "Nazwa — dawka — wieczorem"] }],
  },
];

/** Pozycje listy: dział jako pozycja główna, produkty wcięte pod nim (odhaczenie działu odhacza resztę). */
export function listTemplateChecklist(t: ListTemplate, newId: () => string = () => crypto.randomUUID()): ChecklistItem[] {
  const out: ChecklistItem[] = [];
  for (const s of t.sections) {
    if (s.name) out.push({ id: newId(), text: s.name, checked: false });
    for (const text of s.items) out.push({ id: newId(), text, checked: false, ...(s.name ? { indent: 1 as const } : {}) });
  }
  return out;
}

/** Ta sama lista jako Markdown do menu „/”: działy jako `###`, pozycje jako `- [ ]`. */
export function listTemplateMarkdown(t: ListTemplate): string {
  return t.sections
    .map((s) => [...(s.name ? [`### ${s.name}`] : []), ...s.items.map((i) => `- [ ] ${i}`)].join("\n"))
    .join("\n\n");
}

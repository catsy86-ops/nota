import type { View } from "@/hooks/useFilteredNotes";
import { modShortcut, TAP } from "@/lib/platform";

export const HEADINGS: Record<View, string> = {
  notes: "Zacznij tworzyć",
  archive: "Archiwum jest puste",
  trash: "Kosz jest pusty",
  reminders: "Nie masz żadnych terminów",
  calendar: "Pusty miesiąc",
  shifts: "Pusty grafik",
  study: "",
  debts: "",
  cwiczenia: "",
  canvas: "",
  plans: "",
  today: "Brak notatek z dzisiaj",
  week: "Brak notatek z tego tygodnia",
  label: "Brak notatek z tą etykietą",
  folder: "Zacznij tworzyć",
  widget: "Zacznij tworzyć",
  inbox: "Skrzynka jest pusta",
};

export const DESCRIPTIONS: Record<View, string> = {
  // Poniżej 768 px pasek „Zapisz notatkę…” jest schowany — nową notatkę robi „+” w dolnej nawigacji.
  notes: typeof matchMedia !== "undefined" && matchMedia("(max-width: 767px)").matches
    ? "Stuknij „+” na dole ekranu — są tam też szablony"
    : `${TAP} „Zapisz notatkę…” powyżej (są tam też szablony) lub naciśnij ` + modShortcut("N"),
  archive: "Odłóż notatkę tutaj: wybierz „Archiwizuj” w jej menu, a na telefonie przesuń kafel w lewo.",
  trash: "Usunięte notatki czekają tu 30 dni, potem znikają na dobre. Przywrócisz je z menu notatki.",
  reminders: "Dodaj termin przyciskiem u góry albo wpisz go w notatce, np. „jutro 9:00”.",
  calendar: `${TAP} dzień, aby dodać przypomnienie`,
  shifts: `Wybierz zmianę i ${TAP.toLowerCase()} dni`,
  study: "",
  debts: "",
  cwiczenia: "",
  canvas: "",
  plans: "",
  today: "Notatka pojawi się tu, gdy ją dziś utworzysz albo zmienisz.",
  week: "Notatki z ostatnich 7 dni pojawią się tu, gdy je utworzysz albo zmienisz.",
  label: "Dodaj etykietę, wpisując #nazwę w treści notatki albo wybierając ją w menu notatki.",
  folder: "Przenieś notatkę do tego folderu z jej menu albo wpisz @nazwę folderu przy zapisie.",
  widget: "",
  inbox: "Pomysł zostanie tu, dopóki nie dostanie folderu albo etykiety.",
};

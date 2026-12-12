import type { View } from "@/lib/types/view";

/**
 * Stan widoku w adresie: odświeżenie zostawia w tym samym folderze,
 * systemowe „wstecz” wraca z folderu zamiast zamykać PWA, a notatkę
 * da się otworzyć linkiem (`/notatka/:id`).
 */
interface ViewRoute {
  view: View;
  label: string | null;
  folder: string | null;
  search: string;
  /** Tylko przy `/notatka/:id` — jednorazowe „otwórz tę notatkę”. */
  noteId: string | null;
}

const SIMPLE: Record<string, View> = {
  "": "notes",
  dzis: "today",
  tydzien: "week",
  archiwum: "archive",
  przypomnienia: "reminders",
  kalendarz: "calendar",
  grafik: "shifts",
  dlugi: "debts",
  cwiczenia: "cwiczenia",
  // Plany są zakładką Pracy (2026-11-05): stary adres otwiera Pracę, a ona przełącza się na zakładkę „Plany”.
  plany: "study",
  // Dawny adres działu Praca (był „Nauka”) — stare zakładki i skróty dalej działają.
  nauka: "study",
  praca: "study",
  widget: "widget",
  kosz: "trash",
  skrzynka: "inbox",
  kanwa: "canvas",
};
// Przy kilku adresach jednego widoku wygrywa ostatni (`praca` po `plany` i `nauka`).
const SLUG: Partial<Record<View, string>> = Object.fromEntries(Object.entries(SIMPLE).map(([k, v]) => [v, k]));

function decode(s: string): string {
  try { return decodeURIComponent(s); } catch { return s; }
}

export function parseViewRoute(pathname: string, search: string): ViewRoute {
  const q = new URLSearchParams(search).get("q") ?? "";
  const parts = pathname.replace(/^\/+|\/+$/g, "").split("/");
  const base: ViewRoute = { view: "notes", label: null, folder: null, search: q, noteId: null };
  const [head, arg] = [parts[0] ?? "", parts[1] ? decode(parts[1]) : ""];
  if (head === "folder" && arg) return { ...base, view: "folder", folder: arg };
  if (head === "etykieta" && arg) return { ...base, view: "label", label: arg };
  if (head === "notatka" && arg) return { ...base, noteId: arg };
  if (head in SIMPLE && !parts[1]) return { ...base, view: SIMPLE[head] };
  return base;
}

/**
 * Dzień z adresu kalendarza (`/kalendarz?dzien=YYYY-MM-DD`, K1.5). Zły format → `null`.
 * Kalendarz czyta go po otwarciu i zdejmuje z adresu, a przed otwarciem notatki zapisuje tam bieżący dzień,
 * żeby „wstecz” z notatki wrócił na ten sam dzień.
 */
export function calendarDayFromSearch(search: string): string | null {
  const day = new URLSearchParams(search).get("dzien") ?? "";
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

/** Ścieżka widoku (bez zapytania). Widok bez wymaganego argumentu → Notatki. */
export function viewPath(view: View, opts: { label?: string | null; folder?: string | null } = {}): string {
  if (view === "folder") return opts.folder ? `/folder/${encodeURIComponent(opts.folder)}` : "/";
  if (view === "label") return opts.label ? `/etykieta/${encodeURIComponent(opts.label)}` : "/";
  return `/${SLUG[view] ?? ""}`;
}

/** Zapytanie z `q`, z zachowaniem innych parametrów (`?pair=`, `?share=`, `?new=`). */
export function withSearch(currentSearch: string, q: string): string {
  const params = new URLSearchParams(currentSearch);
  if (q) params.set("q", q); else params.delete("q");
  const s = params.toString();
  return s ? `?${s}` : "";
}

export function notePath(id: string): string {
  return `/notatka/${encodeURIComponent(id)}`;
}

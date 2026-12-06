import type { NoteColor } from "@/lib/types/note";

/** Kolory notatki w kolejności próbek, z polską nazwą (etykieta przycisku i podpowiedź). */
export const NOTE_COLORS: readonly { value: NoteColor; label: string }[] = [
  { value: "default", label: "Domyślny" },
  { value: "coral", label: "Koral" },
  { value: "peach", label: "Brzoskwinia" },
  { value: "sand", label: "Piasek" },
  { value: "mint", label: "Mięta" },
  { value: "sage", label: "Szałwia" },
  { value: "sky", label: "Niebo" },
  { value: "lavender", label: "Lawenda" },
  { value: "rose", label: "Róża" },
];

export const noteColorLabel = Object.fromEntries(NOTE_COLORS.map((c) => [c.value, c.label])) as Record<NoteColor, string>;

/** „Domyślny” ma tło jak papier — bez obrysu biała próbka znika na białym tle (kontrast elementu 3:1). */
export const SWATCH_PLAIN_BORDER = "border-muted-foreground/60";

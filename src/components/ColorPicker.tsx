import type { NoteColor } from "@/hooks/useNotes";
import { NOTE_COLORS, SWATCH_PLAIN_BORDER } from "@/lib/noteColors";

const colorClasses: Record<NoteColor, string> = {
  default: "bg-note",
  coral: "bg-note-coral",
  peach: "bg-note-peach",
  sand: "bg-note-sand",
  mint: "bg-note-mint",
  sage: "bg-note-sage",
  sky: "bg-note-sky",
  lavender: "bg-note-lavender",
  rose: "bg-note-rose",
};

interface ColorPickerProps {
  selected: NoteColor;
  onSelect: (color: NoteColor) => void;
  /** Jeden rząd bez zawijania (rodzic przewija w poziomie). */
  nowrap?: boolean;
}

export function ColorPicker({ selected, onSelect, nowrap = false }: ColorPickerProps) {
  return (
    <div className={`flex gap-1.5 ${nowrap ? "flex-nowrap" : "flex-wrap"}`}>
      {NOTE_COLORS.map((c) => (
        <button
          key={c.value}
          onClick={() => onSelect(c.value)}
          aria-label={c.label}
          data-swatch={c.value}
          aria-pressed={selected === c.value}
          className={`pressable size-7 shrink-0 rounded-full border-2 transition-colors ${colorClasses[c.value]} ${
            selected === c.value ? "border-primary ring-2 ring-primary/30" : c.value === "default" ? SWATCH_PLAIN_BORDER : "border-transparent hover:border-muted-foreground/30"
          }`}
          title={c.label}
        />
      ))}
    </div>
  );
}

export { colorClasses };

import { ListFilter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Note } from "@/hooks/useNotes";
import type { ReminderFilter } from "@/lib/reminderFilter";
import { cn } from "@/lib/utils";

const KINDS: { value: ReminderFilter["kind"]; label: string }[] = [
  { value: "all", label: "Wszystkie" },
  { value: "single", label: "Jednorazowe" },
  { value: "series", label: "Powtarzane" },
  { value: "important", label: "Ważne" },
];

/** Filtr Terminów (T3): rodzaj i etykieta w jednym menu. Przycisk mówi, co jest teraz pokazane. */
export function ReminderFilterMenu({ notes, value, onChange }: { notes: Note[]; value: ReminderFilter; onChange: (f: ReminderFilter) => void }) {
  // Wybrana etykieta zostaje na liście także wtedy, gdy zniknął jej ostatni termin.
  const labels = [...new Set([...notes.filter((n) => n.reminder !== null).flatMap((n) => n.labels), ...(value.label ? [value.label] : [])])].sort((a, b) => a.localeCompare(b, "pl"));
  const active = value.kind !== "all" || value.label !== null;
  const parts = [value.kind === "all" ? null : KINDS.find((k) => k.value === value.kind)?.label, value.label && `#${value.label}`].filter(Boolean);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className={cn("mr-auto max-w-56 coarse:h-11", active && "border-primary/40 text-primary-ink")} aria-label={`Filtr terminów: ${active ? parts.join(", ") : "wszystkie"}`}>
          <ListFilter aria-hidden /><span className="truncate">{active ? parts.join(" · ") : "Filtr"}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 overflow-y-auto">
        <DropdownMenuLabel>Rodzaj</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={value.kind} onValueChange={(kind) => onChange({ ...value, kind: kind as ReminderFilter["kind"] })}>
          {KINDS.map((k) => <DropdownMenuRadioItem key={k.value} value={k.value}>{k.label}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
        {labels.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Etykieta</DropdownMenuLabel>
            {/* Przedrostek „#”: pusta wartość znaczy „każda”, a etykieta może nazywać się dowolnie. */}
            <DropdownMenuRadioGroup value={value.label === null ? "" : `#${value.label}`} onValueChange={(v) => onChange({ ...value, label: v === "" ? null : v.slice(1) })}>
              <DropdownMenuRadioItem value="">Każda</DropdownMenuRadioItem>
              {labels.map((l) => <DropdownMenuRadioItem key={l} value={`#${l}`}>#{l}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

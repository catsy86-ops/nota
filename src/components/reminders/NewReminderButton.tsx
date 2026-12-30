import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReminderQuickAddDialog } from "@/components/calendar/ReminderQuickAddDialog";
import { useShiftOf } from "@/components/calendar/useShiftOf";
import type { Note } from "@/hooks/useNotes";
import type { AttachReminder, CreateReminder } from "@/lib/reminderWriters";

interface NewReminderButtonProps {
  notes: Note[];
  onCreateNote: CreateReminder;
  onAttachReminder: AttachReminder;
}

/**
 * „Nowy termin” w główce Terminów (główna akcja działu, więc bursztynowy). Dialog ten sam co w Kalendarzu (pole tekstowe,
 * dzień, godzina, powtarzanie), ale otwiera się od razu bez wybranej komórki —
 * startuje od dzisiaj, a dzień zmienia się w polu „Dzień”.
 */
export default function NewReminderButton({ notes, onCreateNote, onAttachReminder }: NewReminderButtonProps) {
  const [open, setOpen] = useState(false);
  const shiftOf = useShiftOf();
  // Dzień liczony przy każdym otwarciu, żeby po północy nie zostawał wczorajszy.
  const [day, setDay] = useState(() => new Date());

  return (
    <>
      <Button
        size="sm"
        onClick={() => { setDay(new Date()); setOpen(true); }}
        className="coarse:min-h-11"
      >
        <Plus className="size-3.5 mr-1" aria-hidden />
        Nowy termin
      </Button>
      {open && (
        <ReminderQuickAddDialog
          open
          onOpenChange={setOpen}
          day={day}
          edit={null}
          notes={notes}
          onCreateNote={onCreateNote}
          onAttachReminder={onAttachReminder}
          shiftOf={shiftOf}
        />
      )}
    </>
  );
}

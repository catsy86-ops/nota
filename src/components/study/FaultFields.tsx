import { useEffect, useRef } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { haptic } from "@/lib/haptics";
import { Button } from "@/components/ui/button";
import { FAULT_STAGES, faultStageText, faultTitle } from "@/lib/study/faults";
import { setProblemFault, type JournalEntry } from "@/lib/study/store";

/**
 * Pola otwartej usterki: stan, odpowiedzialny i termin (a opis, dopóki go nie ma). Wspólne dla karty budowy
 * (`SiteFaultsPanel`) i panelu pinezki na planie (PL2) — zapis od razu, bez „Zapisz”.
 */
export function FaultFields({ fault: f }: { fault: JournalEntry }) {
  // Zamknięcie okna z polem w użyciu (Escape, „wstecz”, inna pinezka na iPhonie) nie woła `onBlur`: zapis przy odmontowaniu.
  const pending = useRef<{ text?: string; owner?: string }>({});
  useEffect(() => () => {
    const { text, owner } = pending.current;
    pending.current = {};
    if (text?.trim()) setProblemFault(f.id, { text });
    if (owner !== undefined) setProblemFault(f.id, { owner });
  }, [f.id]);
  return (
    <>
      {!f.text.trim() && (
        <Input aria-label="Opis usterki" placeholder="Co jest nie tak?" maxLength={200} className="coarse:h-11"
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
          onChange={(e) => { pending.current.text = e.target.value; }}
          onBlur={(e) => { delete pending.current.text; if (e.target.value.trim()) setProblemFault(f.id, { text: e.target.value }); }} />
      )}
      <div className="grid grid-cols-3 gap-1" role="group" aria-label={`Stan usterki: ${faultTitle(f)}`}>
        {FAULT_STAGES.map((s) => {
          const on = (f.faultStage ?? null) === s.id;
          return (
            <Button key={s.label} type="button" variant="chip" size="chip" aria-pressed={on} onClick={() => { haptic("selection"); setProblemFault(f.id, { stage: s.id }); }} className="min-w-0 px-1 coarse:px-1 coarse:text-xs">
              {s.label}
            </Button>
          );
        })}
      </div>
      {f.faultStage && f.faultStageAt && <p className="ui-meta">{faultStageText(f)}</p>}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label htmlFor={`fault-owner-${f.id}`} className="text-xs text-muted-foreground">Odpowiedzialny</Label>
          {/* `key`: zmiana z drugiego urządzenia ma być widoczna — inaczej stara wartość z pola wracała przy wyjściu z niego. */}
          <Input key={f.owner ?? ""} id={`fault-owner-${f.id}`} defaultValue={f.owner ?? ""} maxLength={60} placeholder="np. Marek" className="coarse:h-11"
            onChange={(e) => { pending.current.owner = e.target.value; }}
            onBlur={(e) => { delete pending.current.owner; if (e.target.value.trim() !== (f.owner ?? "")) setProblemFault(f.id, { owner: e.target.value }); }} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`fault-due-${f.id}`} className="text-xs text-muted-foreground">Termin</Label>
          <Input id={`fault-due-${f.id}`} type="date" defaultValue={f.due ?? ""} className="coarse:h-11"
            onChange={(e) => setProblemFault(f.id, { due: e.target.value || null })} />
        </div>
      </div>
    </>
  );
}

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { FAULT_STAGES, faultStageText, faultTitle } from "@/lib/study/faults";
import { setProblemFault, type JournalEntry } from "@/lib/study/store";

/**
 * Pola otwartej usterki: stan, odpowiedzialny i termin (a opis, dopóki go nie ma). Wspólne dla karty budowy
 * (`SiteFaultsPanel`) i panelu pinezki na planie (PL2) — zapis od razu, bez „Zapisz”.
 */
export function FaultFields({ fault: f }: { fault: JournalEntry }) {
  return (
    <>
      {!f.text.trim() && (
        <Input aria-label="Opis usterki" placeholder="Co jest nie tak?" maxLength={200} className="coarse:h-11"
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
          onBlur={(e) => { if (e.target.value.trim()) setProblemFault(f.id, { text: e.target.value }); }} />
      )}
      <div className="grid grid-cols-3 gap-1" role="group" aria-label={`Stan usterki: ${faultTitle(f)}`}>
        {FAULT_STAGES.map((s) => {
          const on = (f.faultStage ?? null) === s.id;
          return (
            <button key={s.label} type="button" aria-pressed={on} onClick={() => { haptic("selection"); setProblemFault(f.id, { stage: s.id }); }}
              className={cn("pressable min-w-0 rounded-field border px-1 py-1.5 text-xs coarse:min-h-11", on ? "border-primary bg-primary/10 font-medium text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
              {s.label}
            </button>
          );
        })}
      </div>
      {f.faultStage && f.faultStageAt && <p className="ui-meta">{faultStageText(f)}</p>}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label htmlFor={`fault-owner-${f.id}`} className="text-xs text-muted-foreground">Odpowiedzialny</Label>
          <Input id={`fault-owner-${f.id}`} defaultValue={f.owner ?? ""} maxLength={60} placeholder="np. Marek" className="coarse:h-11"
            onBlur={(e) => { if (e.target.value.trim() !== (f.owner ?? "")) setProblemFault(f.id, { owner: e.target.value }); }} />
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

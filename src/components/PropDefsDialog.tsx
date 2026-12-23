import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { hasPropOptions, isReadOnlyPropType, PROP_LIMITS, PROP_TYPE_LABELS, PROP_TYPES, RETYPE_TYPES, retypePreview, type NoteProps, type PropDef, type PropType } from "@/lib/noteProps";

interface PropDefsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defs: PropDef[];
  onAdd: (name: string, type: PropType, options: string[]) => PropDef | null;
  onUpdate: (id: string, updates: { name?: string; options?: string[] }) => boolean;
  onDelete: (id: string) => void;
  /** Wszystkie notatki, także z archiwum i kosza: liczymy, które wartości pasują do nowego typu (N7). */
  notes: readonly { props?: NoteProps }[];
  onChangeType: (id: string, type: PropType) => void;
}

/** Splits the comma-separated options field into a clean list. */
function parseOptions(text: string): string[] {
  return text.split(",").map((o) => o.trim()).filter(Boolean);
}

/**
 * Zarządzanie polami właściwości: dodaj, zmień nazwę lub opcje wyboru, usuń.
 * Usunięcie kasuje też wartości we wszystkich notatkach — dlatego potwierdzenie w linii.
 */
export function PropDefsDialog({ open, onOpenChange, defs, onAdd, onUpdate, onDelete, notes, onChangeType }: PropDefsDialogProps) {
  const [name, setName] = useState("");
  const [type, setType] = useState<PropType>("text");
  const [options, setOptions] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [retype, setRetype] = useState<{ id: string; type: PropType; fit: number; unfit: number } | null>(null);

  /** Pole bez wartości zmienia typ od razu; z wartościami — po pokazaniu, ile z nich pasuje. */
  const pickType = (def: PropDef, next: PropType) => {
    if (next === def.type) { setRetype(null); return; }
    const preview = retypePreview(def, next, notes);
    if (preview.fit + preview.unfit === 0) { onChangeType(def.id, next); setRetype(null); return; }
    setRetype({ id: def.id, type: next, ...preview });
  };

  const add = () => {
    if (!name.trim()) { setError("Podaj nazwę pola."); return; }
    if (defs.length >= PROP_LIMITS.defs) { setError(`Najwyżej ${PROP_LIMITS.defs} pól.`); return; }
    const def = onAdd(name, type, parseOptions(options));
    if (!def) { setError("Pole o tej nazwie już istnieje."); return; }
    setName(""); setOptions(""); setError(null);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { setError(null); setConfirmId(null); setRetype(null); onOpenChange(next); }}>
      <DialogContent className="max-w-lg max-h-dialog overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Pola notatek</DialogTitle>
          <DialogDescription>Własne właściwości: tekst, liczba, data albo wybór z listy. Wartości ustawiasz w tabeli, w czytniku i w edytorze notatki.</DialogDescription>
        </DialogHeader>

        {defs.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nie ma jeszcze żadnych pól.</p>
        ) : (
          <ul className="space-y-3" aria-label="Istniejące pola">
            {defs.map((def) => (
              <li key={def.id} className="rounded-field border border-border/60 p-3 space-y-2">
                {/* Telefon: nazwa na cały rząd, typ i kosz pod nią — obok siebie z nazwy zostawały trzy litery. */}
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    key={def.name}
                    aria-label={`Nazwa pola ${def.name}`}
                    defaultValue={def.name}
                    maxLength={PROP_LIMITS.name}
                    onBlur={(e) => {
                      const next = e.currentTarget.value;
                      if (next.trim() === def.name) return;
                      if (!onUpdate(def.id, { name: next })) { setError("Nie zapisano: nazwa pusta albo zajęta."); e.currentTarget.value = def.name; }
                      else setError(null);
                    }}
                    className="h-9 max-sm:basis-full sm:w-auto sm:min-w-0 sm:flex-1"
                  />
                  {isReadOnlyPropType(def.type) ? (
                    <span className="shrink-0 text-xs text-muted-foreground">{PROP_TYPE_LABELS[def.type]}</span>
                  ) : (
                    <select
                      aria-label={`Typ pola ${def.name}`}
                      value={retype?.id === def.id ? retype.type : def.type}
                      onChange={(e) => pickType(def, e.target.value as PropType)}
                      className="h-9 rounded-control border max-sm:min-w-0 max-sm:flex-1 border-input bg-background px-2 text-sm coarse:h-11"
                    >
                      {RETYPE_TYPES.map((t) => <option key={t} value={t}>{PROP_TYPE_LABELS[t]}</option>)}
                    </select>
                  )}
                  {confirmId === def.id ? (
                    <span className="flex shrink-0 items-center gap-1 text-xs">
                      <Button size="sm" variant="destructive" onClick={() => { onDelete(def.id); setConfirmId(null); }}>Usuń</Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmId(null)}>Nie</Button>
                    </span>
                  ) : (
                    <Button size="icon-sm" variant="ghost" aria-label={`Usuń pole ${def.name}`} onClick={() => setConfirmId(def.id)}>
                      <Trash2 />
                    </Button>
                  )}
                </div>
                {retype?.id === def.id && (
                  <div role="status" className="space-y-2">
                    <p className="ui-hint">
                      Zmienić typ na „{PROP_TYPE_LABELS[retype.type]}”? Pasuje {retype.fit} z {retype.fit + retype.unfit} wartości.
                      {retype.unfit > 0 && ` Reszta (${retype.unfit}) nie będzie widoczna. Wróci, gdy przywrócisz typ „${PROP_TYPE_LABELS[def.type]}”, chyba że wpiszesz w to miejsce coś nowego.`}
                    </p>
                    <span className="flex gap-1">
                      <Button size="sm" className="coarse:h-11" onClick={() => { onChangeType(def.id, retype.type); setRetype(null); }}>Zmień typ</Button>
                      <Button size="sm" variant="ghost" className="coarse:h-11" onClick={() => setRetype(null)}>Anuluj</Button>
                    </span>
                  </div>
                )}
                {confirmId === def.id && (
                  <p className="ui-hint">Usunąć pole „{def.name}” i jego wartości we wszystkich notatkach?</p>
                )}
                {hasPropOptions(def.type) && (
                  <Input
                    aria-label={`Opcje pola ${def.name}`}
                    defaultValue={(def.options ?? []).join(", ")}
                    placeholder={def.type === "multi" ? "Opcje po przecinku (wiele można zaznaczyć)" : "Opcje po przecinku"}
                    onBlur={(e) => onUpdate(def.id, { options: parseOptions(e.currentTarget.value) })}
                    className="h-9"
                  />
                )}
              </li>
            ))}
          </ul>
        )}

        <form
          className="space-y-2 border-t border-border/60 pt-4"
          onSubmit={(e) => { e.preventDefault(); add(); }}
        >
          <p className="text-sm font-medium">Nowe pole</p>
          <div className="flex flex-wrap gap-2">
            <Input
              aria-label="Nazwa nowego pola"
              value={name}
              maxLength={PROP_LIMITS.name}
              placeholder="np. Klient"
              onChange={(e) => setName(e.target.value)}
              className="h-9 max-sm:basis-full sm:w-auto sm:min-w-0 sm:flex-1"
            />
            <select
              aria-label="Typ nowego pola"
              value={type}
              onChange={(e) => setType(e.target.value as PropType)}
              className="h-9 rounded-control border border-input bg-background px-2 text-sm"
            >
              {PROP_TYPES.map((t) => <option key={t} value={t}>{PROP_TYPE_LABELS[t]}</option>)}
            </select>
          </div>
          {hasPropOptions(type) && (
            <Input
              aria-label="Opcje nowego pola"
              value={options}
              placeholder="Opcje po przecinku, np. Nowe, W toku, Gotowe"
              onChange={(e) => setOptions(e.target.value)}
              className="h-9"
            />
          )}
          {error && <p role="alert" className="text-xs text-destructive-ink">{error}</p>}
          <Button type="submit" size="sm">Dodaj pole</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

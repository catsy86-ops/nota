import { useRef, useState, type RefObject } from "react";
import { FileText } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

/**
 * Potwierdzenie nowego protokołu pomiarów. Aplikacja trzyma jeden protokół na budowę i nie zachowuje gotowych PDF-ów
 * (rejestr odcisków zna tylko skrót), więc okno mówi, co zniknie, i pozwala najpierw zapisać podpisany PDF.
 */
export function NewProtocolDialog({ open, onOpenChange, onSavePdf, saving, onConfirm, focusAfter }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** `true` = plik zapisany. */
  onSavePdf: () => Promise<boolean>;
  saving: boolean;
  onConfirm: () => void;
  /** Przycisk, który otworzył okno, znika razem z podpisem — fokus idzie na początek panelu. */
  focusAfter: RefObject<HTMLElement | null>;
}) {
  const [saved, setSaved] = useState(false);
  const confirmed = useRef(false);
  const [wasOpen, setWasOpen] = useState(false);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setSaved(false);
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent data-testid="new-protocol" onCloseAutoFocus={(e) => {
        if (!confirmed.current) return;
        confirmed.current = false;
        e.preventDefault();
        focusAfter.current?.focus();
      }}>
        <AlertDialogHeader>
          <AlertDialogTitle>Zrobić nowy protokół?</AlertDialogTitle>
          <AlertDialogDescription>
            Zostaną obwody z opisem i kolejnością oraz osoba, uprawnienia, miernik, układ sieci i napięcie próby. Znikną wyniki, oceny, uwagi, oględziny, data, zdjęcia miernika i podpis.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-2">
          <p className="text-sm">Aplikacja nie przechowuje poprzedniego protokołu. Zapisz go najpierw jako PDF.</p>
          <Button type="button" variant="outline" loading={saving} disabled={saving} onClick={() => void onSavePdf().then((ok) => { if (ok) setSaved(true); })} className="w-full coarse:h-11">
            <FileText className="size-4" aria-hidden />Zapisz PDF
          </Button>
          <p role="status" className="ui-hint">{saved ? "PDF poprzedniego protokołu jest zapisany." : ""}</p>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel className="coarse:h-11">Anuluj</AlertDialogCancel>
          <AlertDialogAction disabled={saving} onClick={() => { confirmed.current = true; onConfirm(); }} className="coarse:h-11">Zrób nowy protokół</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

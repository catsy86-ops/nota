import { useRef, useState } from "react";
import { PenLine } from "lucide-react";
import { toast } from "sonner";
import { NoteImage } from "@/components/NoteImage";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ResponsiveDialogContent, ResponsiveDialogFooter } from "@/components/ui/responsive-dialog";
import { dateLong } from "@/lib/dateFormat";
import { imageStore } from "@/lib/imageStore";
import { failToast } from "@/lib/study/failToast";
import { measurePrint, measureSignatureStale, type SiteMeasure } from "@/lib/study/measure";
import { getSiteMeasure, patchMeasureHead } from "@/lib/study/measureStore";
import { SIGNATURE_NAME_MAX, type SiteSignature } from "@/lib/study/signature";
import type { SiteInfo } from "@/lib/study/sites";
import { toastWithUndo } from "@/lib/undoToast";
import { SignaturePad, type SignaturePadHandle } from "./SignaturePad";

/**
 * Podpis osoby z uprawnieniami pod protokołem pomiarów. Obraz idzie do `imageStore`, nagłówek `studyMeasure` dostaje klucz,
 * imię, moment i odcisk treści z chwili otwarcia pola podpisu — zmiana wyników w trakcie (drugi telefon) od razu oznacza
 * podpis jako nieaktualny. Wzór: `SiteSignatureDialog`.
 */
export function MeasureSignatureDialog({ site, measure, open, onOpenChange }: { site: SiteInfo; measure: SiteMeasure; open: boolean; onOpenChange: (open: boolean) => void }) {
  const current = measure.head.signature;
  const stale = measureSignatureStale(measure);
  const [redo, setRedo] = useState(false);
  const [name, setName] = useState("");
  const [empty, setEmpty] = useState(true);
  const [saving, setSaving] = useState(false);
  /** Odcisk treści, pod którą składany jest podpis. */
  const [print, setPrint] = useState("");
  const pad = useRef<SignaturePadHandle>(null);
  const signing = !current || redo;

  // Każde otwarcie zaczyna od czystego pola — korekta w renderze, nie setState w efekcie (jak `SiteSignatureDialog`).
  const [wasOpen, setWasOpen] = useState(false);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setRedo(false);
      setEmpty(true);
      setName(measure.head.person ?? current?.name ?? "");
      setPrint(measurePrint(measure));
    }
  }

  function signAgain() {
    setPrint(measurePrint(getSiteMeasure(site.id)));
    setEmpty(true);
    setRedo(true);
  }

  async function save() {
    setSaving(true);
    try {
      const blob = await pad.current?.toBlob();
      if (!blob) return;
      const image = await imageStore.putBlob(blob);
      patchMeasureHead(site.id, { signature: { image, name: name.trim(), at: Date.now(), print } });
      toast.success("Zapisano podpis — jest na protokole pomiarów");
      onOpenChange(false);
    } catch (err) {
      failToast("Nie udało się zapisać podpisu", err);
    } finally {
      setSaving(false);
    }
  }

  function remove(sig: SiteSignature) {
    patchMeasureHead(site.id, { signature: undefined });
    onOpenChange(false);
    toastWithUndo("Usunięto podpis z protokołu pomiarów", () => patchMeasureHead(site.id, { signature: sig }));
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!saving) onOpenChange(o); }}>
      <ResponsiveDialogContent className="gap-0 p-0 sm:max-w-md" data-testid="measure-signature" onInteractOutside={(e) => { if (signing && !empty) e.preventDefault(); }}>
        <div className="space-y-1 border-b border-border px-5 pb-4 pt-5 pr-12">
          <DialogTitle className="flex items-center gap-1.5 font-display text-lg">
            <PenLine className="size-5 shrink-0 text-primary-ink" aria-hidden />Podpis pod pomiarami
          </DialogTitle>
          <DialogDescription className="text-xs">
            Podpisuje osoba z uprawnieniami. Podpis trafia na protokół pomiarów „{site.name}” (PDF), zostaje na budowie i w kopii danych. Dotyczy wyników wpisanych teraz — późniejsza zmiana będzie zaznaczona.
          </DialogDescription>
        </div>

        {signing ? (
          <form className="space-y-3 px-5 py-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <Field label="Imię i nazwisko osoby z uprawnieniami">
              {(p) => <Input {...p} value={name} maxLength={SIGNATURE_NAME_MAX} autoComplete="off" onChange={(e) => setName(e.currentTarget.value)} placeholder="np. Jan Kowalski" className="coarse:h-11" />}
            </Field>
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="ui-label">Podpis</span>
                <Button type="button" variant="link" size="sm" onClick={() => pad.current?.clear()} disabled={empty} className="px-1.5 text-xs coarse:h-11">Wyczyść</Button>
              </div>
              <SignaturePad ref={pad} onChange={setEmpty} label="Pole podpisu — podpis palcem albo myszą nad linią" />
            </div>
            <ResponsiveDialogFooter className="grid grid-cols-2 gap-2 pt-1 sm:grid sm:space-x-0">
              <Button type="button" variant="outline" onClick={() => (redo ? setRedo(false) : onOpenChange(false))} disabled={saving} className="coarse:h-11">{redo ? "Wróć" : "Anuluj"}</Button>
              <Button type="submit" disabled={empty || saving} className="coarse:h-11">{saving ? "Zapisuję…" : "Zapisz podpis"}</Button>
            </ResponsiveDialogFooter>
          </form>
        ) : (
          <div className="space-y-3 px-5 py-4">
            {stale && (
              <p className="rounded-field bg-warning/10 px-3 py-2 text-sm text-foreground" role="status" data-testid="measure-signature-stale">
                <span className="font-medium">Zmieniono po podpisie.</span> Protokół ma dziś inną treść niż w chwili podpisu i mówi o tym w PDF. Stary podpis zostaje, dopóki nie zapiszesz nowego.
              </p>
            )}
            <figure className="rounded-card border border-border/70 bg-white px-4 pb-2 pt-3">
              <NoteImage imageRef={current.image} loading="eager" alt={`Podpis: ${current.name || "osoba z uprawnieniami"}`}
                className="mx-auto h-24 w-auto max-w-full object-contain" placeholderClassName="h-24" />
              <figcaption className="border-t border-black/35 pt-1 text-center text-xs text-black/75">
                {current.name || "Bez imienia"} · {dateLong(new Date(current.at))}
              </figcaption>
            </figure>
            <ResponsiveDialogFooter className="grid grid-cols-2 gap-2 sm:grid sm:space-x-0">
              <Button type="button" variant="outline" onClick={() => remove(current)} className="coarse:h-11">Usuń podpis</Button>
              <Button type="button" onClick={signAgain} className="coarse:h-11">Podpisz ponownie</Button>
            </ResponsiveDialogFooter>
          </div>
        )}
      </ResponsiveDialogContent>
    </Dialog>
  );
}

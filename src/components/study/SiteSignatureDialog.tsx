import { dateLong } from "@/lib/dateFormat";
import { useCallback, useRef, useState } from "react";
import { PenLine } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveDialogContent, ResponsiveDialogFooter } from "@/components/ui/responsive-dialog";
import { NoteImage } from "@/components/NoteImage";
import { imageStore } from "@/lib/imageStore";
import { setSiteSignature } from "@/lib/study/store";
import { SIGNATURE_NAME_MAX, signatureCovers, type SiteSignature } from "@/lib/study/signature";
import type { SiteInfo } from "@/lib/study/store";
import { toastWithUndo } from "@/lib/undoToast";
import { signedRooms } from "./HandoverDialog";
import { SignaturePad, type SignaturePadHandle } from "./SignaturePad";
import { failToast } from "@/lib/study/failToast";
import { handoverPrint } from "@/lib/study/handover";
import { getSitePoints } from "@/lib/study/pointsStore";
import { getStudy } from "@/lib/study/studyProjection";
import { getJobs } from "@/lib/study/jobsStore";
import { jobCurrency, quotePrint, quoteSummary } from "@/lib/study/jobs";
import { formatIn } from "@/lib/format/money";
import { docLangOf, docT, type DocText } from "@/lib/study/docLang";

const shortText = (s: string) => (s.length > 120 ? `${s.slice(0, 120).trimEnd()}…` : s);
const longDate = (at: number) => dateLong(new Date(at));

/**
 * P2.4: podpis klienta na protokole odbioru. Klient podpisuje palcem na telefonie wykonawcy; obraz
 * idzie do `imageStore`, karta budowy dostaje klucz, imię i moment (`setSiteSignature`). Gotowy podpis
 * można obejrzeć, złożyć od nowa albo usunąć (z „Cofnij” — bajty zostają do sprzątania, najpóźniej 7 dni od zapisu).
 */
export function SiteSignatureDialog({ site, rooms, scope, stale, open, onOpenChange }: { site: SiteInfo; rooms: readonly { id: string; name: string }[]; /** Zakres protokołu z okna odbioru; pusty = cała budowa. */ scope: readonly string[]; /** A3: protokół zmienił się po podpisie. */ stale: boolean; open: boolean; onOpenChange: (open: boolean) => void }) {
  const saved = site.signature;
  /** Podpis pod tym zakresem; podpis innego zakresu zostaje w karcie, dopóki nie zapiszesz nowego. */
  const current = saved && signatureCovers(saved, scope) ? saved : undefined;
  const [redo, setRedo] = useState(false);
  const [name, setName] = useState("");
  const [empty, setEmpty] = useState(true);
  const [saving, setSaving] = useState(false);
  const pad = useRef<SignaturePadHandle>(null);
  const signing = !current || redo;

  // Każde otwarcie zaczyna od czystego pola; imię podpowiada inwestor z karty (albo poprzedni podpisujący).
  // Tylko przy otwarciu — korekta w renderze (poprzedni klucz w stanie), nie setState w efekcie.
  const [wasOpen, setWasOpen] = useState(false);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setRedo(false);
      setEmpty(true);
      setName(saved?.name || site.investor);
    }
  }

  // Telefon trzyma klient: okno mówi w języku dokumentu i tylko o tym, co klient podpisuje.
  const lang = docLangOf(site);
  const t = (s: DocText) => docT(lang, s);
  const job = open ? getJobs().get(site.id) : undefined;
  const quoting = !!job && scope.length === 0 && (job.status === "quote" || job.status === "booked");
  const what = quoting
    ? [`${t("Wycena")}${job.doc?.number ? ` ${job.doc.number}` : ""}`, job.items.length > 0 ? formatIn(jobCurrency(job), quoteSummary(job).payable) : "", shortText(job.scope?.trim() ?? "")]
    : [t("Protokół odbioru"), site.name, scope.length > 0 ? signedRooms(scope, rooms) : ""];

  const onPadChange = useCallback((e: boolean) => setEmpty(e), []);

  async function save() {
    const blob = await pad.current?.toBlob();
    if (!blob) return;
    setSaving(true);
    try {
      const image = await imageStore.putBlob(blob);
      const signedJob = getJobs().get(site.id);
      setSiteSignature(site.id, { image, name: name.trim(), at: Date.now(), print: handoverPrint(getStudy().journal, site, getSitePoints(site.id), scope), ...(signedJob ? { quote: quotePrint(signedJob) } : {}), ...(scope.length > 0 ? { scope: [...scope] } : {}) });
      toast.success("Zapisano podpis klienta");
      onOpenChange(false);
    } catch (err) {
      failToast("Nie udało się zapisać podpisu", err);
    } finally {
      setSaving(false);
    }
  }

  function remove(sig: SiteSignature) {
    setSiteSignature(site.id, null);
    onOpenChange(false);
    toastWithUndo("Usunięto podpis z protokołu", () => setSiteSignature(site.id, sig));
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!saving) onOpenChange(o); }}>
      <ResponsiveDialogContent className="gap-0 p-0 sm:max-w-md" data-testid="site-signature" onInteractOutside={(e) => { if (signing && !empty) e.preventDefault(); }} lang={signing ? lang : undefined}>
        <div className="space-y-1 border-b border-border px-5 pb-4 pt-5 pr-12">
          <DialogTitle className="flex items-center gap-1.5">
            <PenLine className="size-5 shrink-0 text-primary-ink" aria-hidden />{signing ? t("Podpis klienta") : "Podpis klienta"}
          </DialogTitle>
          <DialogDescription>
            {signing
              ? <span data-testid="site-signature-what">{t("Podpisujesz")}: {what.filter(Boolean).join(" · ")}</span>
              : <>Podpis jest na dokumentach „{site.name}”. Usunięcie zdejmie go na wszystkich urządzeniach, ale nie z kopii danych ani PDF-ów zapisanych wcześniej.</>}
          </DialogDescription>
        </div>

        {signing ? (
          <form className="space-y-3 px-5 py-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            {saved && !current && (
              <p className="rounded-field bg-warning/10 px-3 py-2 text-sm text-foreground" role="status" data-testid="site-signature-other">
                Karta trzyma jeden podpis. Nowy zastąpi ten z {longDate(saved.at)} ({signedRooms(saved.scope, rooms)}), więc najpierw wyślij tamten protokół jako PDF.
              </p>
            )}
            <label className="block space-y-1 text-sm">
              <span className="font-medium">{t("Imię i nazwisko podpisującego")}</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value.slice(0, SIGNATURE_NAME_MAX))}
                autoComplete="off"
                placeholder={lang === "pl" ? "np. Jan Kowalski" : undefined}
                className="h-10 w-full rounded-field border border-border bg-background px-3 text-base text-foreground outline-hidden focus:ring-2 focus:ring-ring coarse:h-11 sm:text-sm"
              />
            </label>
            <div className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="font-medium" id="signature-pad-hint">{t("Podpis")}</span>
                <button type="button" onClick={() => pad.current?.clear()} disabled={empty}
                  className="relative rounded-control px-1.5 py-0.5 text-xs font-medium text-primary-ink hover:bg-primary/10 disabled:text-muted-foreground disabled:hover:bg-transparent outline-hidden focus-visible:ring-2 focus-visible:ring-ring coarse:after:absolute coarse:after:-inset-2 coarse:after:content-['']">
                  {t("Wyczyść")}
                </button>
              </div>
              <SignaturePad ref={pad} onChange={onPadChange} label={t("Pole podpisu")} />
              <p className="ui-hint">{t("Podpisz palcem nad linią.")}</p>
            </div>
            <ResponsiveDialogFooter className="grid grid-cols-2 gap-2 pt-1 sm:grid sm:space-x-0">
              <Button type="button" variant="outline" onClick={() => (redo ? setRedo(false) : onOpenChange(false))} disabled={saving} className="pressable h-auto min-h-10 whitespace-normal coarse:min-h-11">
                {t(redo ? "Wróć" : "Anuluj")}
              </Button>
              <Button type="submit" disabled={empty || saving} className="pressable h-auto min-h-10 whitespace-normal coarse:min-h-11">
                {t(saving ? "Zapisuję…" : "Zapisz podpis")}
              </Button>
            </ResponsiveDialogFooter>
          </form>
        ) : (
          <div className="space-y-3 px-5 py-4">
            {stale && (
              <p className="rounded-field bg-warning/10 px-3 py-2 text-sm text-foreground" role="status" data-testid="site-signature-stale">
                <span className="font-medium">Zmieniono po podpisie.</span> Protokół wygląda dziś inaczej niż wtedy, gdy klient go podpisał, i mówi o tym na wydruku. Stary podpis zostaje, dopóki nie zapiszesz nowego.
              </p>
            )}
            <figure className="rounded-card border border-border/70 bg-white px-4 pb-2 pt-3" data-testid="site-signature-current">
              <NoteImage imageRef={current.image} loading="eager" alt={`Podpis: ${current.name || "inwestor"}`}
                className="mx-auto h-24 w-auto max-w-full object-contain" placeholderClassName="h-24" />
              <figcaption className="border-t border-[#1f2a44]/35 pt-1 text-center text-xs text-[#3a4358]">
                {current.name || "Inwestor"} · {longDate(current.at)}
              </figcaption>
            </figure>
            <ResponsiveDialogFooter className="grid grid-cols-2 gap-2 sm:grid sm:space-x-0">
              <Button type="button" variant="outline" onClick={() => remove(current)} className="pressable coarse:h-11">Usuń podpis</Button>
              <Button type="button" onClick={() => { setEmpty(true); setRedo(true); }} className="pressable coarse:h-11">Podpisz ponownie</Button>
            </ResponsiveDialogFooter>
          </div>
        )}
      </ResponsiveDialogContent>
    </Dialog>
  );
}

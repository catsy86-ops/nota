import { useCallback, useMemo, useRef, useState } from "react";
import { BadgePlus, MessageSquareText, PenLine } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveDialogContent, ResponsiveDialogFooter } from "@/components/ui/responsive-dialog";
import { haptic } from "@/lib/haptics";
import { imageStore } from "@/lib/imageStore";
import { toastWithUndo } from "@/lib/undoToast";
import { cn } from "@/lib/utils";
import { CURRENCY_SIGN, formatIn, type Currency } from "@/lib/format/money";
import { parseAmount } from "@/lib/study/billing";
import { extraWorkSms, siteExtraWorks, type ExtraWork } from "@/lib/study/extraWorks";
import { addMarkedNote, removeJournalEntry, setWorkAccepted } from "@/lib/study/journalActions";
import type { JournalEntry } from "@/lib/study/journalEntry";
import { generateSMSLink } from "@/lib/study/paymentReminder";
import type { SiteInfo } from "@/lib/study/sites";
import { SignaturePad, type SignaturePadHandle } from "./SignaturePad";
import { dateDmy } from "@/lib/dateFormat";
import { failToast } from "@/lib/study/failToast";
import { sitePack } from "@/lib/study/trades/registry";

const dmy = dateDmy;

/**
 * P2.1 Roboty dodatkowe w segmencie Pieniądze: opis i kwota (albo „wg stawki”), akceptacja klienta podpisem na ekranie
 * albo zgodą SMS (szkic wiadomości z kwotą, potem „Zapisz zgodę”). Zaakceptowane z kwotą wchodzą do rozliczenia
 * (budowa szefa) albo — przyciskiem „Z robót dodatkowych” — do wyceny fuchy (`SiteJobPanel`).
 */
export function SiteExtraWorksPanel({ site, journal, currency = "PLN" }: { site: SiteInfo; journal: readonly JournalEntry[]; /** Waluta nowych robót: ta sama co wyceny zlecenia. */ currency?: Currency }) {
  const works = useMemo(() => siteExtraWorks(journal, site.id), [journal, site.id]);
  const [text, setText] = useState("");
  const [amount, setAmount] = useState("");
  const [signFor, setSignFor] = useState<ExtraWork | null>(null);
  const [smsSent, setSmsSent] = useState<string | null>(null);

  function add() {
    const parsed = amount.trim() ? parseAmount(amount) : undefined;
    if (amount.trim() && typeof parsed !== "number") { toast.error("Kwota: wpisz np. 350 albo 1250,50 — albo zostaw puste (wg stawki)"); return; }
    const e = addMarkedNote({ site: site.name, text, extraWork: true, ...(typeof parsed === "number" ? { workAmount: parsed, ...(currency === "EUR" ? { workCurrency: "EUR" as const } : {}) } : {}) });
    if (!e) return;
    haptic("success");
    setText("");
    setAmount("");
    toastWithUndo(`Dodano roboty dodatkowe: ${e.text.split("\n")[0]}`, () => removeJournalEntry(e.id));
  }

  function sms(w: ExtraWork) {
    window.location.assign(generateSMSLink(extraWorkSms(site.name, w), site.phone ?? ""));
    setSmsSent(w.id);
  }

  function accept(w: ExtraWork, via: "sign" | "sms", signature?: string) {
    if (!setWorkAccepted(w.id, { via, ...(signature ? { signature } : {}) })) return;
    haptic("success");
    setSmsSent(null);
    toastWithUndo(`Zapisano akceptację: ${w.label}`, () => setWorkAccepted(w.id, null));
  }

  return (
    <section aria-label="Roboty dodatkowe" data-testid="site-extra-works" className={cn(cardVariant(), "space-y-2 p-3")}>
      <h3 className="flex items-center gap-2 section-caps"><BadgePlus className="size-3.5" aria-hidden />Roboty dodatkowe</h3>
      {works.length === 0 ? (
        <p className="text-sm text-muted-foreground">Prace spoza umowy z akceptacją klienta — po akceptacji trafiają do rozliczenia albo wyceny.</p>
      ) : (
        <ul className="space-y-2">
          {works.map((w) => (
            <li key={w.id} className="space-y-1.5 border-b border-dashed border-border/70 pb-2 last:border-b-0" data-extra-work={w.accepted ? "accepted" : "waiting"}>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="min-w-0 break-words">{w.label}</span>
                <span className="shrink-0 font-mono tabular-nums">{w.amount !== undefined ? formatIn(w.currency, w.amount) : "wg stawki"}</span>
              </div>
              {w.accepted ? (
                <p className="text-xs text-success-ink">Zaakceptowane {dmy(w.accepted)} · {w.via === "sms" ? "zgoda SMS" : "podpis"}</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" className="coarse:h-11" onClick={() => setSignFor(w)}>
                    <PenLine className="size-4" aria-hidden />Podpis klienta
                  </Button>
                  {smsSent === w.id ? (
                    <Button type="button" size="sm" className="coarse:h-11" onClick={() => accept(w, "sms")}>Klient zgodził się (SMS)</Button>
                  ) : (
                    <Button type="button" size="sm" variant="outline" className="coarse:h-11" onClick={() => sms(w)}>
                      <MessageSquareText className="size-4" aria-hidden />Zgoda SMS
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <form className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder={`Co, np. ${sitePack(site).examples.extraWork}`} aria-label="Opis robót dodatkowych"
          className="h-10 min-w-0 rounded-field border border-input bg-background px-2.5 text-base outline-hidden focus:ring-2 focus:ring-ring coarse:h-11 sm:text-sm" />
        <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder={CURRENCY_SIGN[currency]} aria-label="Kwota robót dodatkowych (puste = wg stawki)"
          className="h-10 min-w-0 rounded-field border border-input bg-background px-2.5 text-base outline-hidden focus:ring-2 focus:ring-ring coarse:h-11 sm:text-sm" />
        <Button type="submit" variant="outline" disabled={!text.trim()} className="col-span-2 coarse:h-11">Dodaj roboty dodatkowe</Button>
      </form>
      <ExtraWorkSignDialog work={signFor} siteName={site.name} onClose={() => setSignFor(null)} onSigned={(w, ref) => { setSignFor(null); accept(w, "sign", ref); }} />
    </section>
  );
}

function ExtraWorkSignDialog({ work, siteName, onClose, onSigned }: { work: ExtraWork | null; siteName: string; onClose: () => void; onSigned: (w: ExtraWork, ref: string) => void }) {
  const pad = useRef<SignaturePadHandle>(null);
  const [empty, setEmpty] = useState(true);
  const [saving, setSaving] = useState(false);
  const onPadChange = useCallback((e: boolean) => setEmpty(e), []);

  async function save() {
    if (!work) return;
    const blob = await pad.current?.toBlob();
    if (!blob) return;
    setSaving(true);
    try {
      onSigned(work, await imageStore.putBlob(blob));
    } catch (err) {
      failToast("Nie udało się zapisać podpisu", err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={!!work} onOpenChange={(o) => { if (!o && !saving) onClose(); }}>
      <ResponsiveDialogContent className="gap-0 p-0 sm:max-w-md" data-testid="extra-work-sign" onInteractOutside={(e) => { if (!empty) e.preventDefault(); }}>
        <div className="space-y-1 border-b border-border px-5 pb-4 pt-5 pr-12">
          <DialogTitle>Akceptacja robót dodatkowych</DialogTitle>
          <DialogDescription className="text-xs">
            {work ? `${siteName}: ${work.label} — ${work.amount !== undefined ? formatIn(work.currency, work.amount) : "rozliczenie wg stawki"}.` : ""} Podpis zostaje w dzienniku i w kopii danych, nie w paczce budowy.
          </DialogDescription>
        </div>
        <form className="space-y-3 px-5 py-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <SignaturePad ref={pad} onChange={onPadChange} label="Pole podpisu klienta — podpis palcem albo myszą nad linią" />
          <p className="ui-hint">Podaj telefon klientowi — podpisuje palcem nad linią.</p>
          <ResponsiveDialogFooter className="grid grid-cols-2 gap-2 pt-1 sm:grid sm:space-x-0">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving} className="coarse:h-11">Anuluj</Button>
            <Button type="submit" disabled={empty || saving} className="coarse:h-11">{saving ? "Zapisuję…" : "Zapisz podpis"}</Button>
          </ResponsiveDialogFooter>
        </form>
      </ResponsiveDialogContent>
    </Dialog>
  );
}

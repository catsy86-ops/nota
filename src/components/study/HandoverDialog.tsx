import { FileText, MessageCircle, PenLine, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { dateDmy } from "@/lib/dateFormat";
import { signerLabel, STALE_SIGNATURE } from "@/lib/study/handover";
import { signatureCovers } from "@/lib/study/signature";
import type { SiteInfo } from "@/lib/study/sites";
import { sitePack } from "@/lib/study/trades/registry";
import type { DocLang } from "@/lib/study/docLang";
import { DocLangPicker } from "./DocLangPicker";

/** „Łazienka, Kuchnia” — pomieszczenia z podpisu częściowego; usuniętych nie ma już jak nazwać. */
export const signedRooms = (scope: readonly string[] | undefined, rooms: readonly { id: string; name: string }[]) =>
  rooms.filter((r) => scope?.includes(r.id)).map((r) => r.name).join(", ") || "część budowy";

/**
 * B4 planu Pracy 2026-12-23: protokół odbioru w jednym oknie zamiast czterech przycisków w „Papierach” — zakres, podpis
 * klienta i wysłanie jako PDF, tekst albo wydruk. Zakres trzyma karta, więc przeżywa zamknięcie okna.
 */
export function HandoverDialog({ site, rooms, scope, onScope, lang, onLang, untranslated, unchecked, stale, busy, open, onOpenChange, onSign, onPdf, onText, onPrint }: {
  site: SiteInfo;
  rooms: readonly { id: string; name: string }[];
  /** Id pomieszczeń odbioru częściowego; pusty = cała budowa. */
  scope: readonly string[];
  onScope: (scope: string[]) => void;
  lang: DocLang;
  onLang: (lang: DocLang) => void;
  /** Teksty wpisane ręcznie, które w obcojęzycznym protokole zostaną po polsku. */
  untranslated: readonly string[];
  /** Nieodhaczone pozycje listy przed odbiorem. */
  unchecked: number;
  /** Protokół zmienił się po podpisie. */
  stale: boolean;
  busy: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSign: () => void;
  onPdf: () => void;
  onText: () => void;
  onPrint: () => void;
}) {
  // Podpis złożony pod innym zakresem nie trafia na ten protokół (audyt P13).
  const other = site.signature && !signatureCovers(site.signature, scope) ? site.signature : undefined;
  const sig = other ? undefined : site.signature;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-dialog overflow-y-auto sm:max-w-md" data-testid="handover-dialog">
        <DialogHeader>
          <DialogTitle>Protokół odbioru</DialogTitle>
          <DialogDescription>„{site.name}”: {sitePack(site).documents.handoverAbout}.</DialogDescription>
        </DialogHeader>

        {rooms.length > 1 && (
          <div className="space-y-1.5" data-testid="handover-scope-pick">
            <p className="ui-label" id="handover-scope-label">Zakres</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="handover-scope-label">
              <Button type="button" variant="chip" size="chip-md" aria-pressed={scope.length === 0} onClick={() => onScope([])} className={scope.length === 0 ? "font-medium" : "text-muted-foreground"}>
                Cała budowa
              </Button>
              {rooms.map((r) => {
                const on = scope.includes(r.id);
                return (
                  <Button key={r.id} type="button" variant="chip" size="chip-md" aria-pressed={on} onClick={() => onScope(on ? scope.filter((x) => x !== r.id) : [...scope, r.id])} className={on ? "font-medium" : "text-muted-foreground"}>
                    {r.name}
                  </Button>
                );
              })}
            </div>
          </div>
        )}

        <DocLangPicker lang={lang} onLang={onLang} untranslated={untranslated} />

        {unchecked > 0 && !(sig && !stale) && (
          <p className="rounded-field bg-warning/10 px-3 py-2 text-sm text-foreground" role="status" data-testid="handover-unchecked">
            Lista przed odbiorem: nieodhaczone {unchecked}. Klient zobaczy to na protokole, więc odhacz je przed podpisem.
          </p>
        )}

        <div className="flex items-center justify-between gap-3 border-y border-border py-3">
          <div className="min-w-0">
            <p className="ui-label">Podpis klienta</p>
            <p className="break-words text-sm text-muted-foreground">
              {other ? <>Ten zakres nie jest podpisany. Jest podpis na inny: {signerLabel(other)}, {dateDmy(other.at)}, {signedRooms(other.scope, rooms)}.</> : !sig ? "Jeszcze niepodpisany" : <>{signerLabel(sig)}, {dateDmy(sig.at)}{stale && <span className="block text-warning-ink">{STALE_SIGNATURE}</span>}</>}
            </p>
          </div>
          <Button type="button" variant="outline" onClick={onSign} className="shrink-0 coarse:h-11" data-testid="site-signature-open">
            <PenLine className="size-4" aria-hidden />{!sig ? "Podpisz" : stale ? "Podpisz ponownie" : "Zobacz podpis"}
          </Button>
        </div>

        <div className="space-y-2">
          <Button type="button" onClick={onPdf} disabled={busy} className="w-full coarse:h-11"><FileText className="size-4" aria-hidden />{busy ? "Przygotowuję…" : "Wyślij PDF"}</Button>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" onClick={onText} className="coarse:h-11"><MessageCircle className="size-4" aria-hidden />Wyślij tekst</Button>
            <Button type="button" variant="outline" onClick={onPrint} className="coarse:h-11"><Printer className="size-4" aria-hidden />Drukuj</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

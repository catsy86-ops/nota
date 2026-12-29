import { dateLocal } from "@/lib/dateFormat";
import { useMemo } from "react";
import { metersLabel } from "@/lib/study/pipes";
import { PackageCheck, Copy, Check, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { haptic } from "@/lib/haptics";
import { pluralPl } from "@/lib/plural";
import { markSiteOrdered, undoSiteOrdered, useStudyJournal } from "@/lib/study/store";
import { toastWithUndo } from "@/lib/undoToast";
import type { SiteInfo } from "@/lib/study/sites";
import { sitePack, tradeOf } from "@/lib/study/trades/registry";
import { siteOrder, supplierOrderText, whatsappOrderUrl } from "@/lib/study/order";
import { orderLogLine } from "@/lib/study/shortages";
import { docLangOf } from "@/lib/study/docLang";
import { docWordsIn } from "@/lib/study/docWordsIn";
import { setSiteDocLang } from "@/lib/study/siteActions";
import { DocLangPicker } from "./DocLangPicker";
import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * „Do zamówienia” w karcie budowy: kształtki zużyte od ostatniego zamówienia i braki „Brakuje” w jednej
 * wiadomości do hurtowni (kopia albo WhatsApp na numer z karty) oraz zaznaczenie zamówienia — lista
 * kształtek zaczyna się od zera, a braki przechodzą na „Zamówione”; w toaście „Cofnij” (1.7 planu Praca).
 * Zmienia się `orderedAt` karty, historia zamówień (`orders`) i statusy braków.
 */
export function SiteOrderPanel({ site }: { site: SiteInfo }) {
  const journal = useStudyJournal();
  const order = useMemo(() => siteOrder(journal, site.id, site.orderedAt), [journal, site.id, site.orderedAt]);
  const missing = (site.shortages ?? []).filter((x) => x.status === "missing").length;
  const empty = order.items.length === 0 && order.pipes.length === 0 && missing === 0;
  const { pieces, lengths } = sitePack(site).material;
  const lang = docLangOf(site);
  const { message, untranslated } = useMemo(() => {
    const left = new Set<string>();
    return { message: supplierOrderText(site.name, order, site.shortages ?? [], tradeOf(site), docWordsIn(lang, left)), untranslated: [...left] };
  }, [site, order, lang]);
  const since = site.orderedAt
    ? `od ${dateLocal(new Date(site.orderedAt))} (od ostatniego zamówienia)`
    : "od początku budowy";

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      haptic("tap");
      toast.success("Skopiowano listę zamówienia");
    } catch {
      toast.error("Nie udało się skopiować", { description: "Przeglądarka nie dała dostępu do schowka." });
    }
  }

  function sendWhatsApp() {
    haptic("tap");
    window.open(whatsappOrderUrl(message, site.supplierPhone), "_blank", "noopener");
  }

  function markOrdered() {
    haptic("success");
    const undo = markSiteOrdered(site.id);
    if (!undo) return;
    const what = [order.items.length > 0 && pieces.accMany, order.pipes.length > 0 && lengths.accMany, missing > 0 && `${missing} ${missing === 1 ? "brak" : "braki"}`].filter(Boolean).join(" i ");
    toastWithUndo(`Zamówione: ${what}`, () => undoSiteOrdered(undo));
  }

  return (
    <section aria-label="Do zamówienia" data-testid="site-order" className={cn(cardVariant(), "space-y-2 p-3")}>
      <h3 className="flex items-center gap-2 section-caps">
        <PackageCheck className="size-3.5" aria-hidden />
        Do zamówienia
      </h3>
      {missing > 0 && (
        <p className="text-sm" data-testid="site-order-missing">
          + braki do zamówienia: <span className="font-mono tabular-nums">{missing}</span>
          <span className="text-muted-foreground"> (lista w „Braki materiału”)</span>
        </p>
      )}
      {order.items.length === 0 && order.pipes.length === 0 ? (
        missing === 0 && <p className="text-sm text-muted-foreground">Nic do zamówienia {site.orderedAt ? "od ostatniego zamówienia" : `— na budowie nie zużyto ${pieces.gen}`}.</p>
      ) : (
        <ul className="space-y-1 text-sm" data-testid="site-order-items">
          {order.items.map((f) => (
            <li key={f.name} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate">{f.name}</span>
              <span className="shrink-0 font-mono tabular-nums">{f.qty} szt.</span>
            </li>
          ))}
          {order.pipes.map((p) => (
            <li key={`metry-${p.name}`} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate">{p.name}</span>
              <span className="shrink-0 font-mono tabular-nums">{metersLabel(p.cm)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-2xs text-muted-foreground">Liczone {since}{order.entries > 0 && ` · ${order.entries} ${pluralPl(order.entries, ["wpis", "wpisy", "wpisów"])}`}.</p>
      {/* P0.2: pusta lista nie ma czego wysłać — bez martwych przycisków. */}
      {!empty && <DocLangPicker label="Język wiadomości" lang={lang} onLang={(l) => setSiteDocLang(site.id, l)} untranslated={untranslated} />}
      {!empty && <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={copy} className="coarse:h-11">
          <Copy className="mr-1.5 size-4" aria-hidden />Kopiuj listę
        </Button>
        <Button variant="outline" size="sm" onClick={sendWhatsApp} className="coarse:h-11">
          <MessageCircle className="mr-1.5 size-4" aria-hidden />WhatsApp
        </Button>
        <Button size="sm" onClick={markOrdered} className="coarse:h-11">
          <Check className="mr-1.5 size-4" aria-hidden />Oznacz jako zamówione
        </Button>
      </div>}
      {site.orders && site.orders.length > 0 && (
        <details className="disclosure text-xs text-muted-foreground" data-testid="site-order-history">
          <summary className="cursor-pointer select-none py-1 coarse:py-2">Poprzednie zamówienia ({site.orders.length})</summary>
          <ul className="mt-1 space-y-0.5">
            {[...site.orders].reverse().map((o) => <li key={o.at} className="font-mono tabular-nums">{orderLogLine(o)}</li>)}
          </ul>
        </details>
      )}
    </section>
  );
}

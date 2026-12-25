import { lazy, Suspense, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { ToggleRow, Section } from "./SettingsShared";
import { pluralPl } from "@/lib/plural";
import { useSiteDirectory } from "@/lib/study/store";
import { TRADE_IDS, tradeOf, tradePack } from "@/lib/study/trades/registry";
import type { TradeId } from "@/lib/study/trades/types";
import { toggleTrade, tradePrefsStore, useTradePrefs } from "@/lib/study/tradePrefs";
import { applyTrades, switchTrade } from "@/lib/study/tradeSwitch";
import { toastWithUndo } from "@/lib/undoToast";

const TradeGuide = lazy(() => import("@/components/guide/TradeGuide").then((m) => ({ default: m.TradeGuide })));

/**
 * „Branże” (Ustawienia → Ogólne → Praca): które branże ma Praca i która jest bieżąca. Przy jednej włączonej okna Pracy
 * o branżę nie pytają. Wyłączenie niczego nie usuwa — opis mówi, ile budów zostaje. Bieżącą na co dzień zmienia
 * przełącznik obok tytułu Pracy (`TradeSwitch.tsx`); tutaj to ta sama akcja.
 */
export function TradeSettings() {
  const prefs = useTradePrefs();
  // `null` = jeszcze nie otwierany; okno zostaje zamontowane, żeby zamknięcie miało animację.
  const [guide, setGuide] = useState<boolean | null>(null);
  const dir = useSiteDirectory();
  const counts = useMemo(() => {
    const by = new Map<TradeId, number>();
    for (const s of dir) by.set(tradeOf(s), (by.get(tradeOf(s)) ?? 0) + 1);
    return by;
  }, [dir]);

  function toggle(id: TradeId) {
    const next = toggleTrade(prefs, id);
    if (!next) return;
    if (next.on.includes(id)) { tradePrefsStore.set(next); return; }
    // Budowa wyłączanej branży schodzi z ekranu „Budowa”, więc „Cofnij” oddaje i ustawienie, i budowę.
    const { undo } = applyTrades(next);
    const n = counts.get(id) ?? 0;
    toastWithUndo(`Wyłączono branżę: ${tradePack(id).label}`, undo, {
      // To samo id co przełącznik: oba „Cofnij” oddają cały zapis, więc na ekranie ma być tylko ostatnie.
      id: "trade-switch",
      description: [
        n > 0 ? `${n} ${pluralPl(n, ["budowa zostaje", "budowy zostają", "budów zostaje"])} bez zmian.` : null,
        next.def !== prefs.def ? `Nowe budowy: ${tradePack(next.def).label}.` : null,
      ].filter(Boolean).join(" ") || undefined,
    });
  }

  return (
    <Section title="Branże" description="Branża budowy ustala etapy, punkty, materiał, listy i dokumenty. Przełączysz ją też w Pracy, przyciskiem obok tytułu. Ustawienie dotyczy tego urządzenia.">
      {TRADE_IDS.map((id) => {
        const on = prefs.on.includes(id);
        const only = on && prefs.on.length === 1;
        const n = counts.get(id) ?? 0;
        return (
          <ToggleRow key={id} label={tradePack(id).label} checked={on} disabled={only} onCheck={() => toggle(id)}
            desc={[
              only ? "Jedyna włączona — żeby ją wyłączyć, włącz najpierw inną." : tradePack(id).about,
              n > 0 ? `Budowy: ${n}.` : null,
            ].filter(Boolean).join(" ")} />
        );
      })}
      {prefs.on.length > 1 && (
        <label className="flex items-center justify-between gap-4 px-4 py-2 text-sm">
          <span className="min-w-0">
            <span className="block font-semibold">Bieżąca branża</span>
            <span className="ui-hint block">Dostają ją nowe budowy.</span>
          </span>
          <Select value={prefs.def} onChange={(e) => switchTrade(e.target.value as TradeId)} aria-label="Bieżąca branża" className="shrink-0" data-testid="trade-default">
            {prefs.on.map((id) => <option key={id} value={id}>{tradePack(id).label}</option>)}
          </Select>
        </label>
      )}
      <Button type="button" variant="outline" className="self-start coarse:h-11" onClick={() => setGuide(true)} data-testid="trade-guide-open">Jak przełączać branże</Button>
      {guide !== null && <Suspense fallback={null}><TradeGuide open={guide} onClose={() => setGuide(false)} /></Suspense>}
    </Section>
  );
}

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { IOS_INSTALL_STEP, TOUR_SEEN_KEY, TOUR_STEPS, WORK_READY_STEP } from "@/lib/guides";
import { GuideDialog } from "@/components/guide/GuideDialog";
import { IosInstallSteps } from "@/components/InstallHelpDialog";
import { SIGNALS } from "@/lib/storage/names";
import { Button } from "@/components/ui/button";
import { openSettingsTab } from "@/lib/settingsDeepLink";
import { moveRadio } from "@/components/settings/SettingsShared";
import { haptic } from "@/lib/haptics";
import { isPackagedApp } from "@/lib/native/platform";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import { applyPurpose, purposeOf, PURPOSES, whereTips, type Purpose } from "@/lib/purpose";
import { useBottomSlot } from "@/lib/bottomSlot";
import { useHiddenViews } from "@/lib/hiddenViews";
import { tradePrefsStore, useTradePrefs } from "@/lib/study/tradePrefs";
import { TRADE_IDS, tradePack } from "@/lib/study/trades/registry";
import type { TradeId } from "@/lib/study/trades/types";

const PHONE_QUERY = "(max-width: 767px)";

const PURPOSE_TEXT: Record<Purpose, { label: string; desc: string }> = {
  notes: { label: "Notatki i przypomnienia", desc: "Notatki, terminy i kalendarz" },
  work: { label: "Praca na budowie", desc: "Do tego dziennik, wyceny, faktury i grafik" },
  all: { label: "Wszystko", desc: "Także długi i ćwiczenia" },
};
type TradeChoice = TradeId | "both";
const TRADE_CHOICES: readonly TradeChoice[] = [...TRADE_IDS, "both"];

/**
 * Samouczek na start (pierwsze uruchomienie i „Więcej → Samouczek”): pytanie, do czego są NOTKI, i „Gotowe”.
 * Odpowiedź działa od razu i zapisuje się w zwykłych ustawieniach działów, paska i branż (`lib/purpose.ts`), więc
 * „Pomiń” niczego nie psuje. Na iPhonie w Safari przy pierwszym uruchomieniu wcześniej jest karta o dodaniu do ekranu.
 */
export function OnboardingTour({ onOpenWork }: { /** Koniec pierwszego samouczka z odpowiedzią „Praca na budowie”. */ onOpenWork?: () => void }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [firstRun, setFirstRun] = useState(false);
  const { isIos, isInstalled } = usePwaInstall();
  const hidden = useHiddenViews();
  const slot = useBottomSlot();
  const trades = useTradePrefs();
  const purpose = purposeOf(hidden);
  const native = isPackagedApp();
  const toWork = firstRun && purpose === "work";
  const base = toWork ? TOUR_STEPS.map((s) => (s.id === "ready" ? WORK_READY_STEP : s)) : TOUR_STEPS;
  const steps = firstRun && isIos && !isInstalled && !native ? [IOS_INSTALL_STEP, ...base] : base;
  const id = steps[step]?.id;

  useEffect(() => {
    let seen = true;
    try { seen = !!localStorage.getItem(TOUR_SEEN_KEY); } catch { /* prywatne okno — nie pokazuj */ }
    if (seen) return;
    const t = setTimeout(() => { setFirstRun(true); setOpen(true); }, 700);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    function onTour() { setFirstRun(false); setStep(0); setOpen(true); }
    window.addEventListener(SIGNALS.tour, onTour);
    return () => window.removeEventListener(SIGNALS.tour, onTour);
  }, []);

  function close() {
    try { localStorage.setItem(TOUR_SEEN_KEY, "1"); } catch { /* prywatne okno */ }
    setOpen(false);
    setStep(0);
  }

  const pickPurpose = (p: Purpose) => { if (p !== purpose) { haptic("selection"); applyPurpose(p); } };
  const trade: TradeChoice = trades.on.length > 1 ? "both" : trades.on[0];
  const pickTrade = (t: TradeChoice) => {
    if (t === trade) return;
    haptic("selection");
    tradePrefsStore.set(t === "both" ? { on: [...TRADE_IDS], def: trades.def } : { on: [t], def: t });
  };

  /** PW2, 4.2: aplikacja Android i aplikacja z ekranu iPhone'a mają osobną pamięć, więc pierwszy start wygląda, jakby notatki zniknęły. */
  const moveIn = id === "welcome" && (native || (isIos && isInstalled)) && (
    <div className="space-y-1.5" role="group" aria-label="Przenieś dane z przeglądarki" data-testid="tour-move-in">
      <p className="ui-hint">Masz już notatki w przeglądarce? Aplikacja ich nie widzi, przenieś je tutaj.</p>
      <div className="flex justify-center gap-2">
        <Button type="button" variant="outline" size="sm" className="coarse:h-11" onClick={() => { close(); openSettingsTab("sync"); }}>Zeskanuj kod QR</Button>
        <Button type="button" variant="outline" size="sm" className="coarse:h-11" onClick={() => { close(); openSettingsTab("backup"); }}>Wczytaj plik kopii</Button>
      </div>
    </div>
  );

  const ring = "pressable border outline-hidden focus-visible:ring-2 focus-visible:ring-ring";
  const picked = (on: boolean) => (on ? "border-primary bg-primary/10" : "border-input hover:bg-muted/50");
  const choose = id === "welcome" && (
    <div className="space-y-3">
      <div role="radiogroup" aria-label="Do czego użyjesz NOTEK" className="space-y-2" data-testid="tour-purpose">
        {PURPOSES.map((p) => (
          <button key={p} type="button" role="radio" aria-checked={p === purpose} tabIndex={p === (purpose ?? PURPOSES[0]) ? 0 : -1}
            onKeyDown={(e) => { moveRadio<Purpose>(e, PURPOSES, purpose ?? PURPOSES[0], pickPurpose); e.stopPropagation(); }}
            onClick={() => pickPurpose(p)}
            className={cn(ring, "block w-full rounded-card px-3 py-2 text-left", picked(p === purpose))}>
            <span className="block text-sm font-semibold">{PURPOSE_TEXT[p].label}</span>
            <span className="block text-xs text-muted-foreground">{PURPOSE_TEXT[p].desc}</span>
          </button>
        ))}
      </div>
      {purpose === "work" && (
        <div role="radiogroup" aria-labelledby="tour-trade-label" className="flex flex-wrap items-center gap-1.5" data-testid="tour-trade">
          <span id="tour-trade-label" className="w-full text-left text-xs text-muted-foreground">Twoja branża</span>
          {TRADE_CHOICES.map((t) => (
            <button key={t} type="button" role="radio" aria-checked={t === trade} tabIndex={t === trade ? 0 : -1}
              onKeyDown={(e) => { moveRadio<TradeChoice>(e, TRADE_CHOICES, trade, pickTrade); e.stopPropagation(); }}
              onClick={() => pickTrade(t)}
              className={cn(ring, "rounded-full px-3 py-1 text-sm coarse:min-h-11", picked(t === trade), t === trade && "font-medium")}>
              {t === "both" ? "Obie" : tradePack(t).label}
            </button>
          ))}
        </div>
      )}
      {moveIn}
    </div>
  );
  const install = id === "install" && <IosInstallSteps />;

  const phone = typeof matchMedia !== "undefined" && matchMedia(PHONE_QUERY).matches;
  const tips = whereTips(hidden, slot, phone);
  // U3.4: dwa wyjścia o danych zostają na ostatniej karcie — dane są tylko na tym urządzeniu.
  const ready = id === "ready" && (
    <div className="space-y-3">
      {tips.length > 0 && (
        <dl className="mx-auto grid w-fit grid-cols-[auto_auto] gap-x-2 gap-y-0.5 text-left text-sm" aria-label="Gdzie co jest" data-testid="tour-where">
          {tips.map((t) => (
            <div key={t.id} className="contents"><dt className="font-semibold">{t.label}</dt><dd className="text-muted-foreground">{t.where}</dd></div>
          ))}
        </dl>
      )}
      <div className="space-y-1.5" data-testid="tour-data-actions">
        <p className="ui-hint">Dane są tylko na tym urządzeniu.</p>
        <div className="flex justify-center gap-2">
          <Button type="button" variant="outline" size="sm" className="coarse:h-11" onClick={() => {
            close();
            void import("@/lib/backup/actions").then((m) => m.exportNow(async () => { openSettingsTab("backup"); return false; }));
          }}>Zrób kopię</Button>
          <Button type="button" variant="outline" size="sm" className="coarse:h-11" onClick={() => { close(); openSettingsTab("sync"); }}>
            Połącz urządzenie
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <GuideDialog
      open={open}
      label="Samouczek"
      steps={steps}
      step={step}
      onStep={setStep}
      onClose={(finished) => { close(); if (finished && toWork) onOpenWork?.(); }}
      extra={install || choose || ready || undefined}
      compact={id !== "ready"}
      doneLabel={toWork ? "Otwórz Pracę" : "Zaczynamy"}
      testId="onboarding-tour"
    />
  );
}

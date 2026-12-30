import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { GUIDE_EVENT, markGuideSeen, shouldAutoShow, WORK_STEPS, type GuideStep } from "@/lib/guides";
import { getStudy, siteDirectoryOf } from "@/lib/study/store";
import { isDemoSite } from "@/lib/study/demoSite";
import { entrySiteId } from "@/lib/study/siteKey";
import { yjsStore } from "@/lib/yjsStore";
import { useTradePrefs } from "@/lib/study/tradePrefs";
import { BASE_TRADE, tradePack } from "@/lib/study/trades/registry";
import type { TradeId } from "@/lib/study/trades/types";
import { materialPhrase } from "@/lib/study/trades/words";
import { GuideDialog } from "./GuideDialog";
import { TradeGuide } from "./TradeGuide";

/** Karty przewodnika słowami włączonych branż; przy samym hydrauliku tekst z `WORK_STEPS` bez zmian. */
function stepsFor(on: readonly TradeId[], def: TradeId): GuideStep[] {
  if (on.length === 1 && on[0] === BASE_TRADE) return WORK_STEPS;
  const material = (t: string) => t.replace("kształtki i rury", materialPhrase(on));
  const { podejscie, proba, montaz } = tradePack(def).points.stepLabel;
  return WORK_STEPS.map((s) => {
    if (s.id === "journal") return { ...s, desc: material(s.desc), ...(s.phone ? { phone: material(s.phone) } : {}) };
    if (s.id === "points" && def !== BASE_TRADE) return { ...s, chip: "3 kroki", desc: s.desc.replace("podejście, próba, biały montaż", `${podejscie}, ${proba}, ${montaz}`) };
    return s;
  });
}

/**
 * Przewodnik po Pracy (5 kart: wpis, karta budowy, punkty, materiał, rozliczenie). Sam z siebie
 * przy pierwszym wejściu do Pracy, w której jest już budowa, a nie ma jeszcze własnego wpisu (4.7: na pustym ekranie karty opisują coś, czego nie widać,
 * a tuż po założeniu budowy zasłaniałyby jej kartę); potem z przycisku „?” w nagłówku Dziennika (`openGuide("work")`).
 */
export function WorkGuide() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [trades, setTrades] = useState(false);
  const { on, def } = useTradePrefs();
  const steps = useMemo(() => stepsFor(on, def), [on, def]);
  const last = step === steps.length - 1;

  useEffect(() => {
    if (!shouldAutoShow("work")) return;
    let timer: number | undefined;
    let live = true;
    void yjsStore.ready().then(() => {
      const study = getStudy();
      // Kto ma już własny wpis, zna drogę; wpisy przykładowej budowy się nie liczą.
      const started = study.journal.some((e) => !isDemoSite(entrySiteId(e)));
      if (live && !started && siteDirectoryOf(study).length > 0) timer = window.setTimeout(() => setOpen(true), 600);
    });
    return () => { live = false; window.clearTimeout(timer); };
  }, []);

  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent).detail === "work") { setStep(0); setOpen(true); } };
    window.addEventListener(GUIDE_EVENT, on);
    return () => window.removeEventListener(GUIDE_EVENT, on);
  }, []);

  function close() {
    markGuideSeen("work");
    setOpen(false);
    setStep(0);
  }

  return (
    <>
      <GuideDialog open={open} label="Przewodnik po Pracy" steps={steps} step={step} onStep={setStep} onClose={close} doneLabel="Do roboty" testId="work-guide"
        extra={last ? <Button type="button" variant="outline" size="sm" className="mx-auto coarse:h-11" onClick={() => { close(); setTrades(true); }}>Jak przełączać branże</Button> : undefined} />
      <TradeGuide open={trades} onClose={() => setTrades(false)} />
    </>
  );
}

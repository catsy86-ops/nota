import { useState } from "react";
import { TRADE_STEPS } from "@/lib/guides";
import { GuideDialog } from "./GuideDialog";

/** „Jak przełączać branże”: pięć kart. Otwiera je Ustawienie „Branże” i ostatnia karta przewodnika po Pracy. */
export function TradeGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [step, setStep] = useState(0);
  return (
    <GuideDialog open={open} label="Jak przełączać branże" steps={TRADE_STEPS} step={step} onStep={setStep}
      onClose={() => { setStep(0); onClose(); }} doneLabel="Rozumiem" testId="trade-guide" />
  );
}

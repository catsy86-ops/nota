import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { haptic } from "@/lib/haptics";
import { localDayKey } from "@/lib/dayDone";
import { addPricingItem, PRICING_PRICE_MAX, removePricingItem } from "@/lib/pricing";
import { csvFixed2 } from "@/lib/format/money";
import { priceWithUnit } from "@/lib/units";
import { toastWithUndo } from "@/lib/undoToast";
import { amountInput, money, parseAmount } from "@/lib/study/billing";
import { cleanRateInput, computeRate, CONTRIBUTIONS_YEAR, EMPLOYER_CONTRIBUTIONS, GUS_SURVEY, minHourly, rateInputStore, type RateInput } from "@/lib/study/myRate";
import { getPricing, setPricing } from "@/lib/study/pricingStore";
import { SITE_RATE_MAX, type SiteInfo } from "@/lib/study/sites";
import { setSiteRate } from "@/lib/study/store";
import { tradePack } from "@/lib/study/trades/registry";
import type { TradeId } from "@/lib/study/trades/types";
import { Result } from "./CalculatorParts";

const FIELDS = [
  { key: "wage", label: "Twój zarobek [zł/h brutto]", placeholder: "np. 45" },
  { key: "contributions", label: "Składki [%]", placeholder: amountInput(EMPLOYER_CONTRIBUTIONS) },
  { key: "costs", label: "Koszty firmy [zł/mies.]", placeholder: "np. 2000" },
  { key: "hours", label: "Praca w miesiącu [h]", placeholder: "np. 168" },
  { key: "paidHours", label: "Z tego płaci klient [h]", placeholder: "np. 120" },
] as const satisfies readonly { key: keyof RateInput; label: string; placeholder: string }[];

/** Nazwa pozycji cennika z wyliczoną stawką; drugie dodanie podmienia cenę zamiast dublować pozycję. */
const PRICING_NAME = "Robocizna";

/**
 * „Moja stawka” (B3): ile brać za godzinę, żeby zostało tyle, ile chcesz zarobić. W rozliczeniu budowy ustawia stawkę
 * godzinową tej budowy, w Kalkulatorach dopisuje pozycję „zł/h” do cennika. Średnia z GUS to zarobek pracownika
 * w całej grupie zawodów, więc wchodzi tylko na życzenie i zawsze z opisem, czego dotyczy.
 */
export function MyRateCalc({ trade, site }: { trade: TradeId; site?: SiteInfo }) {
  const { wages } = tradePack(trade);
  const [draft, setDraft] = useState<Record<keyof RateInput, string>>(() => {
    const saved = rateInputStore.get();
    return { wage: amountInput(saved.wage), contributions: amountInput(saved.contributions), costs: amountInput(saved.costs), hours: amountInput(saved.hours), paidHours: amountInput(saved.paidHours) };
  });
  // Pole z literówką nie liczy się wcale i jest oznaczone — wynik nigdy nie powstaje z odciętej liczby.
  const parsed = Object.fromEntries(FIELDS.map(({ key }) => [key, parseAmount(draft[key], true)])) as Record<keyof RateInput, number | null | undefined>;
  const input = cleanRateInput(parsed);
  const bad = (key: keyof RateInput) => parsed[key] !== null && input[key] === undefined;
  const tooManyPaid = input.hours !== undefined && input.paidHours !== undefined && input.paidHours > input.hours;
  const result = FIELDS.some(({ key }) => bad(key)) || tooManyPaid ? null : computeRate(input);
  const min = minHourly(localDayKey());

  function change(key: keyof RateInput, value: string) {
    const next = { ...draft, [key]: value };
    setDraft(next);
    rateInputStore.set(cleanRateInput(Object.fromEntries(FIELDS.map((f) => [f.key, parseAmount(next[f.key], true)]))));
  }

  function applyRate(rate: number) {
    if (site) {
      if (rate > SITE_RATE_MAX) { toast.error(`Stawka budowy może mieć najwyżej ${money(SITE_RATE_MAX)}`); return; }
      const prev = site.rate ?? null;
      setSiteRate(site.id, rate);
      haptic("success");
      toastWithUndo(`Stawka budowy: ${priceWithUnit(rate, "h")}`, () => setSiteRate(site.id, prev));
      return;
    }
    if (rate > PRICING_PRICE_MAX) { toast.error(`Cena w cenniku może mieć najwyżej ${money(PRICING_PRICE_MAX)}`); return; }
    const prev = getPricing();
    const same = prev.items.find((i) => i.name === PRICING_NAME && i.unit === "h");
    const next = same ? { items: prev.items.map((i) => (i === same ? { ...i, price: rate } : i)) } : addPricingItem(prev, PRICING_NAME, rate, "ogólny", "h");
    if (next === prev) { toast.error("Cennik jest pełny — usuń z niego jakąś pozycję"); return; }
    setPricing(next);
    haptic("success");
    // Cofa tylko tę pozycję: cennik mógł się w międzyczasie zmienić na drugim urządzeniu.
    toastWithUndo(`W cenniku: ${PRICING_NAME} ${priceWithUnit(rate, "h")}`, () => {
      const now = getPricing();
      setPricing(same ? { items: now.items.map((i) => (i.id === same.id ? { ...i, price: same.price } : i)) } : removePricingItem(now, next.items.at(-1)!.id));
    });
  }

  const missing = result && [
    result.missing.includes("costs") && "kosztów firmy",
    result.missing.includes("time") && "czasu, za który klient nie płaci (dojazdy, zakupy, wyceny)",
  ].filter(Boolean).join(" ani ");

  return (
    <section className="space-y-2 border-t border-border pt-3" aria-label="Moja stawka" data-testid="my-rate">
      <h3 className="font-semibold">Moja stawka</h3>
      {/* Do dołu: przy dużej czcionce etykieta może się złamać, a pola w parze mają stać równo. */}
      <div className="grid grid-cols-2 items-end gap-2">
        {FIELDS.map(({ key, label, placeholder }) => (
          <label key={key} className={key === "wage" ? "col-span-2 space-y-1 text-xs text-muted-foreground" : "space-y-1 text-xs text-muted-foreground"}>
            {label}
            <input inputMode="decimal" value={draft[key]} onChange={(e) => change(key, e.target.value)} placeholder={placeholder}
              aria-invalid={bad(key) || (key === "paidHours" && tooManyPaid) || undefined}
              className="h-11 w-full min-w-0 rounded-field border border-input bg-background px-3 font-mono text-base tabular-nums text-foreground outline-hidden focus:ring-2 focus:ring-ring aria-invalid:border-destructive" />
          </label>
        ))}
      </div>
      <Button type="button" variant="chip-add" size="chip" onClick={() => change("wage", csvFixed2(wages.hourly))} data-testid="my-rate-gus">
        Wstaw średnią GUS: {priceWithUnit(wages.hourly, "h")}
      </Button>
      <p className="text-2xs text-muted-foreground">
        {GUS_SURVEY}: {wages.group}. To zarobek pracownika, nie cena usługi.
        {" "}Składki {amountInput(EMPLOYER_CONTRIBUTIONS)}% to etat w {CONTRIBUTIONS_YEAR}; na własnej działalności wpisz swoje. Koszty firmy to auto, narzędzia, księgowa.
      </p>

      {tooManyPaid && <p role="note" className="text-sm text-destructive-ink">Klient nie może płacić za więcej godzin, niż pracujesz.</p>}
      {result && (
        <dl className="space-y-0.5 text-sm" data-testid="my-rate-steps">
          <Step label="Godzina ze składkami" value={money(result.withContributions)} />
          {result.costsPerHour > 0 && <Step label="Koszty firmy na godzinę" value={`+ ${money(result.costsPerHour)}`} />}
          {input.hours !== undefined && input.paidHours !== undefined && <Step label="Płatne godziny" value={`${amountInput(input.paidHours)} z ${amountInput(input.hours)}`} />}
        </dl>
      )}
      <Result label={missing ? "Sam koszt godziny" : "Stawka dla klienta"} value={result && csvFixed2(result.rate)} unit="zł/h" testId="my-rate-result" />
      {missing && <p className="ui-hint">Nie obejmuje {missing}.</p>}
      <p className="ui-hint">To kwota bez VAT. Jeśli jesteś jego podatnikiem, dolicz VAT na wycenie i fakturze.</p>
      {min !== undefined && input.wage !== undefined && input.wage > 0 && input.wage < min && (
        <p role="note" className="text-sm text-destructive-ink">Najniższa stawka na zleceniu to {priceWithUnit(min, "h")}.</p>
      )}
      <Button type="button" variant="outline" size="sm" disabled={!result} onClick={() => result && applyRate(result.rate)} className="coarse:h-11" data-testid="my-rate-use">
        {site ? "Ustaw jako stawkę budowy" : "Dodaj do cennika"}
      </Button>
    </section>
  );
}

function Step({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="shrink-0 font-mono tabular-nums">{value}</dd>
    </div>
  );
}

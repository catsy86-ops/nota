import { setInvoicing, useInvoicing } from "@/lib/study/invoicing";
import { useState } from "react";
import { useShifts } from "@/lib/shifts";
import { ShiftSettingsDialog } from "@/components/shifts/ShiftSettingsDialog";
import { Button } from "@/components/ui/button";
import { FoldedSection, Section, ToggleRow } from "./SettingsShared";
import { setSiteArrival, useSiteArrival } from "@/lib/study/siteArrivalPrefs";
import { WorkSetupToggles } from "@/components/study/WorkSetupCard";
import { isStoreBuild } from "@/lib/native/platform";
import { setWeatherOn, useWeatherOn } from "@/lib/study/weatherPrefs";
import { setOneHand, useOneHand } from "@/lib/study/oneHandPrefs";
import { SERIES_MAX } from "@/lib/ksef/numbering";
import { CompanySettings } from "./CompanySettings";
import { setSeries, useSeries } from "@/lib/ksef/sellerPrefs";
import { AUTHOR_MAX, setAuthor, setQuoteTerms, useAuthor, useQuoteTerms } from "@/lib/study/companyPrefs";
import { setPricing, usePricing } from "@/lib/study/pricingStore";
import { InvoiceExportSettings } from "./InvoiceExportSettings";
import { PricingManager } from "./PricingManager";
import { TradeSettings } from "./TradeSettings";
import { defaultTrade } from "@/lib/study/tradePrefs";
import { tradePack } from "@/lib/study/trades/registry";
import { FingerprintCheck } from "./FingerprintCheck";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Praca i Grafik: ustawienia Grafiku (norma, nadgodziny, zarobek) są w `ShiftSettingsDialog`, który otwiera się
 * z Grafiku. Tu jest drugie wejście, żeby z Ustawień dało się je znaleźć (faza 2c).
 */
function WorkSettingsLink() {
  const data = useShifts();
  const [open, setOpen] = useState(false);
  return (
    <Section title="Praca i Grafik" description="Norma, nadgodziny i zarobek liczą się z ustawień Grafiku. Zmiany zapisują się od razu.">
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} className="gap-1.5 coarse:h-11">
        Ustawienia grafiku
      </Button>
      <ShiftSettingsDialog open={open} onOpenChange={setOpen} settings={data} />
    </Section>
  );
}

/** Ustawienia → Praca: branże, firma, wyceny i faktury, podpis we wpisach, Grafik i skróty na budowie (U3.2). */
export function WorkSettings() {
  const siteArrival = useSiteArrival();
  const weatherOn = useWeatherOn();
  const oneHand = useOneHand();
  const quoteTerms = useQuoteTerms();
  const pricing = usePricing();
  const author = useAuthor();
  const invoiceSeries = useSeries();
  const invoicing = useInvoicing();

  return (
    <div className="space-y-4">
      <TradeSettings />
      <CompanySettings />

      <Section title="Cennik robocizny (zlecenia własne)">
        <Label className="text-xs text-muted-foreground">Własne pozycje, np. „{tradePack(defaultTrade()).examples.laborPrice}” albo „Malowanie: 25 zł/m²”. Podpowiadają się w wycenie i synchronizują z innymi urządzeniami</Label>
        <PricingManager pricing={pricing} onUpdate={setPricing} />
      </Section>

      <Section title="Domyślne warunki wyceny">
        <Label htmlFor="quote-terms" className="text-xs text-muted-foreground">Np. termin realizacji, zaliczka, gwarancja. W wycenie wstawisz je przyciskiem „Wstaw domyślne warunki” (zostaje na tym urządzeniu)</Label>
        <textarea id="quote-terms" key={quoteTerms} defaultValue={quoteTerms} maxLength={500} rows={3} placeholder="np. Termin realizacji: 5 dni roboczych. Zaliczka 30% przed rozpoczęciem prac."
          onBlur={(e) => { if (e.target.value.trim() !== quoteTerms) setQuoteTerms(e.target.value); }}
          className="w-full rounded-field border border-input bg-background px-2.5 py-2 text-base text-foreground outline-hidden focus:ring-2 focus:ring-ring sm:text-sm" />
      </Section>

      <ToggleRow
        label="Wystawiam faktury"
        desc="Wyłącz, jeśli nie prowadzisz firmy. Znikną przyciski faktur, paczka dla księgowej i ustawienia KSeF. Wystawione faktury zostają."
        checked={invoicing}
        onCheck={setInvoicing}
      />

      {invoicing && <>
      <Section title="Faktury (KSeF): seria numeracji">
        <Label htmlFor="invoice-series" className="text-xs text-muted-foreground">
          Numer faktury to FV/seria/rok/kolejny, a korekty FK/seria/rok/kolejny. Jeśli faktury wystawiasz z kilku telefonów, każdy powinien mieć inną serię (np. A i B) — wtedy numery się nie powtórzą. Zostaje na tym urządzeniu.
        </Label>
        <Input id="invoice-series" key={invoiceSeries} defaultValue={invoiceSeries} maxLength={SERIES_MAX} placeholder="A" className="w-28 font-mono"
          onBlur={(e) => { if (e.target.value.trim().toUpperCase() !== invoiceSeries) setSeries(e.target.value); }} />
      </Section>

      <Section title="Faktury (KSeF): zaszyfrowany plik">
        <InvoiceExportSettings />
      </Section>
      </>}

      <Section title="Twoje imię w Pracy">
        <Label htmlFor="study-author" className="text-xs text-muted-foreground">Podpisuje Twoje wpisy, braki, punkty i godziny na budowach. Gdy pracujecie w kilka osób, każda wpisuje swoje imię na swoim telefonie — wtedy godziny się nie nadpisują. Na swoich urządzeniach wpisz wszędzie to samo imię.</Label>
        <Input id="study-author" key={author} defaultValue={author} maxLength={AUTHOR_MAX} placeholder="np. Marek"
          onBlur={(e) => { if (e.target.value.trim() !== author) setAuthor(e.target.value); }} />
      </Section>

      <WorkSettingsLink />
      <FoldedSection id="praca-robota-tresc" title="Praca pod robotę" state={isStoreBuild() ? "skróty, położenie" : "skróty, położenie, pogoda"} description="To samo, co karta na Budowie: skróty, które na budowie oszczędzają stuknięcia.">
        <WorkSetupToggles arrival={false} />
        <ToggleRow
          label="Podpowiedź „Jesteś przy budowie”"
          desc="Przy otwarciu aplikacji jedno sprawdzenie położenia: gdy stoisz przy budowie z zapisaną lokalizacją i nie ma jeszcze wejścia dziś, pojawi się pytanie „Wchodzę?”. Położenie zostaje w przeglądarce."
          checked={siteArrival}
          onCheck={setSiteArrival}
        />
        {!isStoreBuild() && <ToggleRow
          label="Pogoda we wpisach"
          desc="Temperatura i opad z modelu pogodowego, przy budowach z zapisaną lokalizacją. Do Open-Meteo trafiają: przybliżone położenie budowy (ok. 5 km), data wpisu i adres IP telefonu. Przełącznik działa tylko na tym urządzeniu."
          checked={weatherOn}
          onCheck={setWeatherOn}
        />}
        <ToggleRow
          label="Układ do jednej ręki na zakładce Budowa"
          desc="Wybór budowy, karta i szybkie akcje (zdjęcie, wpis głosem, brak) przesuwają się na dół ekranu, a cele mają co najmniej 56 px. Tylko na tym urządzeniu."
          checked={oneHand}
          onCheck={setOneHand}
        />
      </FoldedSection>
      <FoldedSection id="praca-odcisk-tresc" title="Sprawdź odcisk protokołu" state="kod ze stopki PDF">
        <FingerprintCheck />
      </FoldedSection>
    </div>
  );
}

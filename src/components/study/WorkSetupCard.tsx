import { useState } from "react";
import { Check, HardHat } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ToggleRow } from "@/components/settings/SettingsShared";
import { useBottomSlot } from "@/lib/bottomSlot";
import { useStartView } from "@/lib/startView";
import { setSiteArrival, useSiteArrival } from "@/lib/study/siteArrivalPrefs";
import { applyValues, isPresetActive, PRESETS } from "@/lib/appearancePresets";
import { applyAppearanceValues } from "@/lib/appearanceCode";
import { toastWithUndo } from "@/lib/undoToast";
import { setOpenInWork, setWorkInBottomBar, workSetupDoneStore } from "@/lib/study/workSetup";

const SITE_PRESET = PRESETS.find((p) => p.id === "site")!;

/**
 * W0.1: ustawienia przydatne w pracy w jednym miejscu — Praca w dolnym pasku, zestaw wyglądu „Budowa”,
 * „Jesteś przy budowie” i otwieranie aplikacji w Pracy. Te same magazyny co w Ustawieniach, więc zmiana tu
 * jest zmianą tam. `arrival={false}` — w Ustawieniach, gdzie ten przełącznik ma już swoje miejsce.
 */
export function WorkSetupToggles({ arrival = true }: { arrival?: boolean }) {
  const bottomSlot = useBottomSlot();
  const startView = useStartView();
  const siteArrival = useSiteArrival();
  // Zestaw to wartości kilku kluczy wyglądu, bez własnego magazynu — sprawdzany przy wejściu i po własnych kliknięciach.
  const [presetOn, setPresetOn] = useState(() => isPresetActive(SITE_PRESET.values));

  function applyPreset() {
    const before = applyValues(SITE_PRESET.values, { full: false });
    setPresetOn(true);
    toastWithUndo("Zestaw: Budowa", () => { applyAppearanceValues(before, { replace: true }); setPresetOn(isPresetActive(SITE_PRESET.values)); });
  }

  return (
    <div className="space-y-2">
      <ToggleRow label="Praca w dolnym pasku" desc="Praca zamiast Terminów obok „+” — jedno stuknięcie z każdego miejsca." checked={bottomSlot === "study"} onCheck={setWorkInBottomBar} />
      <ToggleRow label="Otwieraj aplikację w Pracy" desc="Po stuknięciu ikony i po 4 h przerwy od razu Praca." checked={startView === "study"} onCheck={setOpenInWork} />
      {arrival && <ToggleRow label="Wybór budowy po przyjeździe" desc="Przy otwarciu jedno sprawdzenie położenia: stoisz przy budowie — pytamy „Wchodzę?”. Położenie zostaje w telefonie." checked={siteArrival} onCheck={setSiteArrival} />}
      <div className={cn(cardVariant("inset"), "flex items-center justify-between gap-4 px-4 py-3")}>
        <div className="min-w-0">
          <p className="text-sm font-semibold">Zestaw wyglądu „Budowa”</p>
          <p className="ui-hint mt-0.5">Większy tekst, wyraźne ramki i kontrast na słońce. Wyłączysz w Ustawieniach → Wygląd.</p>
        </div>
        {presetOn ? (
          <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary-ink" data-testid="work-setup-preset-on"><Check className="size-4" aria-hidden />Włączony</span>
        ) : (
          <Button type="button" size="sm" variant="outline" onClick={applyPreset} className="shrink-0 coarse:min-h-11" aria-label="Włącz zestaw wyglądu „Budowa”">Włącz</Button>
        )}
      </div>
    </div>
  );
}

const dismiss = () => workSetupDoneStore.set(true);

/** Karta na Budowie po dodaniu pierwszej prawdziwej budowy. „Nie teraz” i „Gotowe” chowają ją na zawsze. */
export function WorkSetupCard({ style }: { style?: React.CSSProperties }) {
  return (
    <section className={cn(cardVariant(), "space-y-3 p-4")} aria-labelledby="work-setup-title" data-testid="work-setup" style={style}>
      <div className="flex items-start gap-3">
        <HardHat className="mt-0.5 size-5 shrink-0 text-primary-ink" aria-hidden />
        <div className="min-w-0">
          <h3 id="work-setup-title" className="title-section">Ustaw Pracę pod robotę</h3>
          <p className="ui-hint">Cztery ustawienia, które na budowie oszczędzają stuknięcia. Później znajdziesz je w Ustawieniach.</p>
        </div>
      </div>
      <WorkSetupToggles />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={dismiss} className="coarse:min-h-11">Nie teraz</Button>
        <Button type="button" onClick={dismiss} className="coarse:min-h-11">Gotowe</Button>
      </div>
    </section>
  );
}

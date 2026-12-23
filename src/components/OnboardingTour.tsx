import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { INTERESTS, readyTips, TOUR_SEEN_KEY, TOUR_SKINS, TOUR_STEPS, type Interest } from "@/lib/guides";
import { GuideDialog } from "@/components/guide/GuideDialog";
import { SIGNALS } from "@/lib/storage/names";
import { Button } from "@/components/ui/button";
import { openSettingsTab } from "@/lib/settingsDeepLink";
import { setSkin, useSkin, type Skin } from "@/lib/skins";
import { SKIN_META } from "@/lib/skinGallery";
import { moveRadio } from "@/components/settings/SettingsShared";
import { haptic } from "@/lib/haptics";
import { isNativeShell } from "@/lib/native/platform";

const PHONE_QUERY = "(max-width: 767px)";

/**
 * Samouczek na start (pierwsze uruchomienie i „Więcej → Samouczek”), U15: trzy karty — działy, styl, gotowe.
 * Wybór działów decyduje, co wypisze karta „Gotowe”; opisy działów są w podpowiedziach przy pierwszym wejściu.
 * Treść w `lib/guides.ts`.
 */
export function OnboardingTour() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [interests, setInterests] = useState<Set<Interest>>(() => new Set(INTERESTS.map((i) => i.id)));
  const skin = useSkin();
  const id = TOUR_STEPS[step]?.id;

  useEffect(() => {
    let seen = true;
    try { seen = !!localStorage.getItem(TOUR_SEEN_KEY); } catch { /* prywatne okno — nie pokazuj */ }
    if (seen) return;
    const t = setTimeout(() => setOpen(true), 700);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    function onTour() { setStep(0); setOpen(true); }
    window.addEventListener(SIGNALS.tour, onTour);
    return () => window.removeEventListener(SIGNALS.tour, onTour);
  }, []);

  function close() {
    try { localStorage.setItem(TOUR_SEEN_KEY, "1"); } catch { /* prywatne okno */ }
    setOpen(false);
    setStep(0);
  }

  function flip(i: Interest) {
    setInterests((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i); else next.add(i);
      return next;
    });
  }

  /** PW2: aplikacja Android ma osobną bazę (`https://localhost`), więc pierwszy start wygląda, jakby notatki zniknęły. */
  const moveIn = id === "welcome" && isNativeShell() && (
    <div className="space-y-1.5" role="group" aria-label="Przenieś dane z przeglądarki" data-testid="tour-move-in">
      <p className="ui-hint">Masz już notatki w przeglądarce? Aplikacja ich nie widzi, przenieś je tutaj.</p>
      <div className="flex justify-center gap-2">
        <Button type="button" variant="outline" size="sm" className="coarse:h-11" onClick={() => { close(); openSettingsTab("sync"); }}>Zeskanuj kod QR</Button>
        <Button type="button" variant="outline" size="sm" className="coarse:h-11" onClick={() => { close(); openSettingsTab("backup"); }}>Wczytaj plik kopii</Button>
      </div>
    </div>
  );

  const chip = "pressable inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm coarse:min-h-11";
  const choose = id === "welcome" && (
    <div className="space-y-4">
    <div className="flex flex-wrap justify-center gap-1.5" role="group" aria-label="Czego używasz">
      <span className={cn(chip, "border-primary bg-primary/10 font-medium")}>
        <Check className="size-3.5" aria-hidden />Notatki
      </span>
      {INTERESTS.map((i) => {
        const on = interests.has(i.id);
        return (
          <button key={i.id} type="button" onClick={() => flip(i.id)} aria-pressed={on}
            className={cn(chip, on ? "border-primary bg-primary/10 font-medium text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
            {on && <Check className="size-3.5" aria-hidden />}{i.label}
          </button>
        );
      })}
    </div>
    {moveIn}
    </div>
  );

  // Cztery próbki zamiast całej galerii: kolory z miniatur galerii, wybór działa od razu (jak w Ustawieniach).
  const pickSkin = (s: Skin) => { if (s !== skin) { haptic("selection"); setSkin(s); } };
  const tabStop = (TOUR_SKINS as readonly string[]).includes(skin) ? skin : TOUR_SKINS[0];
  const styles = id === "style" && (
    <div role="radiogroup" aria-label="Styl aplikacji" className="grid grid-cols-4 gap-2" data-testid="tour-skins">
      {TOUR_SKINS.map((s) => {
        const meta = SKIN_META[s];
        const p = meta.preview;
        const on = s === skin;
        return (
          <button key={s} type="button" role="radio" aria-checked={on} tabIndex={s === tabStop ? 0 : -1}
            onKeyDown={(e) => moveRadio<Skin>(e, TOUR_SKINS, skin, pickSkin)}
            onClick={() => pickSkin(s)}
            className={cn("pressable rounded-card p-1 outline-hidden focus-visible:ring-2 focus-visible:ring-ring", on && "bg-primary/10 ring-2 ring-primary")}>
            <span aria-hidden className="relative block aspect-square rounded-control ring-1 ring-foreground/10" style={{ backgroundColor: p.bg, color: p.ink }}>
              <span className="absolute left-1.5 top-1 text-base leading-none" style={{ fontFamily: meta.font, fontWeight: 600 }}>Aa</span>
              <span className="absolute inset-x-1.5 bottom-1.5 block h-2 rounded-full" style={{ backgroundColor: p.accent }} />
            </span>
            <span className="mt-1 block truncate text-2xs font-medium">{meta.label}</span>
          </button>
        );
      })}
    </div>
  );

  const phone = typeof matchMedia !== "undefined" && matchMedia(PHONE_QUERY).matches;
  const tips = readyTips(interests, phone);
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
      steps={TOUR_STEPS}
      step={step}
      onStep={setStep}
      onClose={close}
      extra={choose || styles || ready || undefined}
      doneLabel="Zaczynamy"
      testId="onboarding-tour"
    />
  );
}

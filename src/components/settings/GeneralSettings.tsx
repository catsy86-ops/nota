import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { useViewPrefs, setViewPref, VIEW_PREF_GROUPS } from "@/lib/viewPrefs";
import { colorClasses } from "@/components/ColorPicker";
import { useConfirmPrefs, setConfirmPref } from "@/lib/confirmPrefs";
import type { NoteColor } from "@/hooks/useNotes";
import { cn } from "@/lib/utils";
import { ResetSectionButton, Section, ToggleRow } from "./SettingsShared";
import { UpdateSettings } from "./UpdateSettings";
import { VaultSettings } from "./VaultSettings";
import { ClipperSettings } from "./ClipperSettings";
import { FeatureFlagsSettings } from "./FeatureFlagsSettings";
import { MOD_KEY } from "@/lib/platform";
import { hasDictationConsent, withdrawDictationConsent } from "@/hooks/useDictation";
import { hasLocalSpeechApi, installLocalSpeech, localSpeechReady, localSpeechStatus, setLocalSpeechReady } from "@/lib/localSpeech";
import { cardVariant } from "@/components/ui/card";

const COLORS: NoteColor[] = ["default", "coral", "peach", "sand", "mint", "sage", "sky", "lavender", "rose"];

/** Polskie nazwy kolorów — czytnik ekranu i podpowiedź mówią po polsku, nie kluczem z kodu. */
const COLOR_LABEL: Record<NoteColor, string> = {
  default: "domyślny", coral: "koralowy", peach: "brzoskwiniowy", sand: "piaskowy", mint: "miętowy",
  sage: "szałwiowy", sky: "niebieski", lavender: "lawendowy", rose: "różowy",
};

const SHORTCUTS: { keys: string; desc: string }[] = [
  { keys: `${MOD_KEY} + N`, desc: "Nowa notatka" },
  { keys: "Alt + N", desc: "Nowa notatka (alternatywnie)" },
  { keys: `${MOD_KEY} + K`, desc: "Paleta poleceń" },
  { keys: "/  •  Alt + S", desc: "Skup się na wyszukiwarce" },
  { keys: "Alt + T", desc: "Przejdź do trybu „Dziś”" },
  { keys: "Alt + W", desc: "Przejdź do trybu „Ten tydzień”" },
  { keys: "↑↑↓↓←→←→ B A", desc: "Konami — niespodzianka 🎉" },
  { keys: "+ / - / 0", desc: "Zoom w trybie prezentacji notatki" },
  { keys: "Esc", desc: "Zamknij dialogi i tryb prezentacji" },
  { keys: "[[Tytuł]]", desc: "Link do innej notatki w treści" },
  { keys: "[[Tytuł#Nagłówek]]", desc: "Link do nagłówka w innej notatce" },
  { keys: "@", desc: "Wzmianka: data (dziś, jutro) albo notatka" },
  { keys: `${MOD_KEY} + Enter`, desc: "Zapisz nową notatkę" },
  { keys: `${MOD_KEY} + Shift + Enter`, desc: "Zapisz i dodaj kolejną" },
];

/**
 * „Ogólne”: aplikacja i notatki — aktualizacje, edytor, prywatne notatki, dyktowanie, funkcje w przygotowaniu, skróty.
 * Powiadomienia i Praca mają własne zakładki (U3.2).
 */
export function GeneralSettings() {
  const confirmPrefs = useConfirmPrefs();
  const prefs = useViewPrefs();

  return (
    <div className="space-y-4">
      <UpdateSettings />

      <div className="space-y-4">
        <Section title="Domyślny kolor nowej notatki">
          <div className="flex flex-wrap gap-2">
            {COLORS.map((c) => (
              <button
                key={c}
                onClick={() => setViewPref("defaultNoteColor", c)}
                data-swatch={c}
                aria-label={`Kolor ${COLOR_LABEL[c]}`}
                aria-pressed={prefs.defaultNoteColor === c}
                className={cn(
                  "size-9 coarse:size-11 rounded-full border-2 transition-transform",
                  colorClasses[c],
                  prefs.defaultNoteColor === c ? "border-primary scale-110 ring-2 ring-primary/30" : "border-border/60 hover:scale-105"
                )}
                title={COLOR_LABEL[c]}
              />
            ))}
          </div>
        </Section>

        <ToggleRow
          label="Sprawdzanie pisowni"
          desc="Włącza wbudowane sprawdzanie pisowni przeglądarki w polach edycji."
          checked={prefs.spellcheck}
          onCheck={(v) => setViewPref("spellcheck", v)}
        />

        <ToggleRow
          label="Wstawiaj datę i godzinę na początku nowej notatki"
          desc="Przy zapisie nowa notatka dostaje w pierwszej linii np. „10 gru 2026, 14:35”."
          checked={prefs.stampNewNote}
          onCheck={(v) => setViewPref("stampNewNote", v)}
        />

        <ToggleRow
          label="Pytaj przed przeniesieniem do kosza"
          desc="Pokazuje przyjazne potwierdzenie. Po akcji i tak masz przycisk „Cofnij”."
          checked={confirmPrefs.trash}
          onCheck={(v) => setConfirmPref("trash", v)}
        />

        <ToggleRow
          label="Pytaj przed archiwizacją"
          desc="Potwierdzenie przed przeniesieniem notatki do Archiwum."
          checked={confirmPrefs.archive}
          onCheck={(v) => setConfirmPref("archive", v)}
        />

        <Section title={`Autozapis ${prefs.autosaveSeconds === 0 ? "(wyłączony)" : `co ${prefs.autosaveSeconds} s`}`}>
          <Slider
            value={[prefs.autosaveSeconds]}
            min={0} max={30} step={5}
            aria-label="Autozapis: co ile sekund"
            onValueChange={([v]) => setViewPref("autosaveSeconds", v)}
          />
          <p className="ui-hint mt-1.5">
            {prefs.autosaveSeconds === 0
              ? "Bez zapisu cyklicznego. Edycja i tak zapisuje się przy wyjściu z pola oraz gdy kafel zniknie z widoku."
              : "Edycja będzie zapisywana automatycznie po przerwie w pisaniu — oraz zawsze przy wyjściu z pola."}
          </p>
        </Section>

        <ResetSectionButton title="edytor" keys={VIEW_PREF_GROUPS.edytor} />
      </div>

      <VaultSettings />

      <div className="space-y-4">
        <DictationConsentRow />
        <ClipperSettings />
      </div>

      <FeatureFlagsSettings />

      {/* Skróty klawiszowe są bezużyteczne na telefonie. */}
      <div id="ogolne-skroty" className="pt-2 space-y-2 [@media(pointer:coarse)]:hidden">
        <p className="ui-hint mb-2">Lista skrótów dostępnych w aplikacji:</p>
        {SHORTCUTS.map((s) => (
          <div key={s.keys} className={cn(cardVariant("inset"), "flex items-center justify-between gap-3 px-4 py-2.5")}>
            <span className="text-sm text-foreground">{s.desc}</span>
            <kbd className="font-mono text-xs bg-background border border-border/60 rounded-control px-2 py-1 text-foreground/80">{s.keys}</kbd>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Zgoda na dyktowanie: stan i „Cofnij zgodę”. Bez zgody pierwsze dyktowanie zapyta ponownie. */
function DictationConsentRow() {
  const [consent, setConsent] = useState(hasDictationConsent);
  return (
    <Section title="Dyktowanie głosem">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {consent
            ? "Zgoda udzielona. Nagranie głosu idzie do rozpoznawania mowy przeglądarki (w Chrome: Google). Notatki zostają na urządzeniu."
            : "Zgody nie udzielono. Pierwsze dyktowanie zapyta o nią."}
        </p>
        <Button
          variant="outline"
          size="sm"
          disabled={!consent}
          className="coarse:h-11"
          onClick={() => {
            withdrawDictationConsent();
            setConsent(false);
            toast("Cofnięto zgodę na dyktowanie");
          }}
        >
          Cofnij zgodę
        </Button>
      </div>
      <LocalDictationRow />
    </Section>
  );
}

/**
 * H6.1: dyktowanie na urządzeniu. Przeglądarka jest pytana **tylko po stuknięciu** — w części wersji
 * Chromium samo pytanie wywraca kartę (`localSpeech.ts`). Bez API wiersza nie ma.
 */
function LocalDictationRow() {
  const [ready, setReady] = useState(localSpeechReady);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  if (!hasLocalSpeechApi()) return null;

  async function check() {
    setBusy(true);
    setNote(null);
    try {
      let st = await localSpeechStatus();
      if (st === "downloadable" || st === "downloading") {
        setNote("Pobieranie polskiego…");
        st = (await installLocalSpeech()) ? "available" : "unavailable";
      }
      setReady(st === "available");
      if (st === "available") { setNote(null); toast.success("Polski jest na urządzeniu — dyktowanie działa bez internetu"); }
      else setNote("Ta przeglądarka nie ma polskiego do dyktowania bez internetu (albo pobieranie się nie udało).");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3" data-testid="local-dictation">
      <p className="text-sm text-muted-foreground">
        <span className="font-medium text-foreground">Bez internetu. </span>
        {ready
          ? "Polski na urządzeniu — dyktowanie działa bez internetu, a głos nie wychodzi z telefonu."
          : note ?? "Polski pobrany na telefon: dyktowanie zadziała bez internetu, a głos nie wyjdzie z telefonu."}
      </p>
      {ready ? (
        <Button variant="outline" size="sm" className="coarse:h-11" onClick={() => { setLocalSpeechReady(false); setReady(false); toast("Dyktowanie znowu przez usługę przeglądarki"); }}>
          Wyłącz
        </Button>
      ) : (
        <Button variant="outline" size="sm" className="coarse:h-11" disabled={busy} onClick={() => void check()}>
          {busy ? "Sprawdzam…" : "Sprawdź i pobierz polski"}
        </Button>
      )}
    </div>
  );
}

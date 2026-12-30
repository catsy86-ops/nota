import { Suspense } from "react";
import { lazyOptional } from "@/lib/lazyOptional";
import { FEATURE_IDS, setFeature, useFeatureFlags, type FeatureId } from "@/lib/featureFlags";
import { FoldedSection, ToggleRow } from "./SettingsShared";

// Faza 9: karta modelu (przy wyłączonej fladze tylko „Usuń model”, gdy jest) — moduł AI ładuje się leniwie.
const MeaningSettings = lazyOptional(() => import("./MeaningSettings").then((m) => ({ default: m.MeaningSettings })));

/** Opisy po polsku, prostym językiem: co się zmieni, nie jak to jest zbudowane. */
const FEATURE_COPY: Record<FeatureId, { label: string; desc: string }> = {
  cmEditor: { label: "Nowy edytor z podglądem", desc: "Formatowanie widać od razu, gdy piszesz. Treść zostaje ta sama." },
  labelOcr: { label: "Etykieta ze zdjęcia w Diecie", desc: "Kalorie i białko odczytane ze zdjęcia tabeli wartości odżywczych. Zawsze do poprawienia. Silnik rozpoznawania (kilka MB) pobiera się raz." },
  canvasBoard: { label: "Kanwa", desc: "Nowy dział: kartka, na której układasz notatki, teksty i linki i łączysz je strzałkami. Plik .canvas otworzysz też w Obsidianie." },
  diskFolder: { label: "Folder z notatkami na dysku", desc: "Notatki jako pliki .md w wybranym folderze komputera, w obie strony — zmiany z Obsidiana czy Notatnika wracają do aplikacji. Ustawienia → Kopia i dane. Tylko Chrome i Edge na komputerze." },
  meaningSearch: { label: "Szukanie po znaczeniu", desc: "Wyszukiwarka znajduje notatki o tym samym, choć zapisane innymi słowami, a czytnik pokazuje podobne notatki. Model (ok. 150 MB) pobierasz raz, potem działa bez internetu. Notatki prywatne są pomijane." },
  workTrials: { label: "Funkcje próbne w Pracy", desc: "We wpisie: spadek z poziomicy telefonu, odczyt tagu NFC i streszczenie AI. Spadek, kod i streszczenie zapisane już we wpisach zostają widoczne." },
};

export function FeatureFlagsSettings() {
  const flags = useFeatureFlags();
  return (
    <FoldedSection id="ogolne-proby-tresc" title="Funkcje w przygotowaniu" state={`włączone ${FEATURE_IDS.filter((id) => flags[id]).length} z ${FEATURE_IDS.length}`}
      description="Funkcje działają, ale czekają na próbę na telefonie. Domyślnie są wyłączone.">
        {FEATURE_IDS.map((id) => (
          <div key={id} className="space-y-2">
            <ToggleRow
              label={FEATURE_COPY[id].label}
              desc={FEATURE_COPY[id].desc}
              checked={flags[id]}
              onCheck={(on) => setFeature(id, on)}
            />
            {id === "meaningSearch" && (
              <Suspense fallback={null}>
                <MeaningSettings enabled={flags.meaningSearch} />
              </Suspense>
            )}
          </div>
        ))}
    </FoldedSection>
  );
}

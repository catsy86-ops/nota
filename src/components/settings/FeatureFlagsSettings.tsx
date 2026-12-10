import { FEATURE_IDS, setFeature, useFeatureFlags, type FeatureId } from "@/lib/featureFlags";
import { Section, ToggleRow } from "./SettingsShared";

/** Opisy po polsku, prostym językiem: co się zmieni, nie jak to jest zbudowane. */
const FEATURE_COPY: Record<FeatureId, { label: string; desc: string }> = {
  cmEditor: { label: "Nowy edytor z podglądem", desc: "Formatowanie widać od razu, gdy piszesz. Treść zostaje ta sama." },
  labelOcr: { label: "Etykieta ze zdjęcia w Diecie", desc: "Kalorie i białko odczytane ze zdjęcia tabeli wartości odżywczych. Zawsze do poprawienia. Silnik rozpoznawania (kilka MB) pobiera się raz." },
  workTrials: { label: "Funkcje próbne w Pracy", desc: "We wpisie: spadek z poziomicy telefonu, odczyt tagu NFC i streszczenie AI. Spadek, kod i streszczenie zapisane już we wpisach zostają widoczne." },
};

export function FeatureFlagsSettings() {
  const flags = useFeatureFlags();
  return (
    <Section title="Funkcje w przygotowaniu">
      <p className="ui-hint">
        Funkcje działają, ale czekają na próbę na telefonie. Domyślnie są wyłączone.
      </p>
      <div className="space-y-2">
        {FEATURE_IDS.map((id) => (
          <ToggleRow
            key={id}
            label={FEATURE_COPY[id].label}
            desc={FEATURE_COPY[id].desc}
            checked={flags[id]}
            onCheck={(on) => setFeature(id, on)}
          />
        ))}
      </div>
    </Section>
  );
}

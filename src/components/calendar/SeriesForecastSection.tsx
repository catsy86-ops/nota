import { useMemo } from "react";
import { NoteGroupSection } from "@/components/NoteGroupSection";
import type { Note } from "@/hooks/useNotes";
import { weekSeriesForecasts } from "@/lib/reminderForecast";
import { SeriesForecastRows } from "./SeriesForecastRows";
import { useNow } from "@/lib/dayClock";

/** Sekcja „Prognoza serii” w widoku Terminy. Ładowana leniwie — rozwijanie serii nie idzie do paczki startowej. */
export default function SeriesForecastSection({ notes }: { notes: Note[] }) {
  // Okno „dziś + 7 dni” przesuwa się o północy i po powrocie do karty (B2.5), nie tylko przy zmianie listy.
  const now = useNow(0);
  const forecasts = useMemo(() => weekSeriesForecasts(notes, now), [notes, now]);
  if (forecasts.length === 0) return null;
  return (
    <NoteGroupSection groupKey="reminders-series" label="Prognoza serii (najbliższe 7 dni)" count={forecasts.length}>
      <SeriesForecastRows forecasts={forecasts} />
    </NoteGroupSection>
  );
}

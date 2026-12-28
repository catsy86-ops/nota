import { pluralPl } from "@/lib/plural";
import { startOfDayOf } from "@/lib/dueTerms";

/**
 * W3.1 planu „Praca w pracy”: jedna linia stanu danych na Budowie — czy to, co zapisałem, jest bezpieczne, także bez
 * zasięgu. Same istniejące dane: zapis do IndexedDB (`saveStatus`), kopia dzienna (`snapshotMarks.ts`),
 * kolejka zdjęć (`photoQueue`) i synchronizacja (`syncTone`). Czysta funkcja — tekst i ton do testów.
 */
export interface DataStatusInput {
  save: "idle" | "saving" | "saved" | "error";
  /**
   * Kopia dzienna: `ok` — treść zabezpieczona w chwili `at` (zapis, dzisiejsza już jest albo bez zmian od ostatniej);
   * `none` — jeszcze nie sprawdzano; `unsupported` — przeglądarka bez OPFS; `error` — zapis się nie udał.
   */
  snapshot: { state: "ok"; at: number } | { state: "none" | "unsupported" | "error" };
  now: number;
  photosQueued: number;
  /** `null` — urządzenie nie jest w grupie synchronizacji. */
  sync: "connected" | "connecting" | "silent" | "offline" | "error" | "rekeyed" | null;
  /** Pliki aplikacji w telefonie (`offlineShort`); `null` — jeszcze nie sprawdzone albo nie dotyczy. */
  offline?: string | null;
}


function snapshotText(snap: DataStatusInput["snapshot"], now: number): string {
  if (snap.state !== "ok") return { none: "kopia: jeszcze nie było", unsupported: "kopia dzienna: niedostępna w tej przeglądarce", error: "kopia: błąd zapisu" }[snap.state];
  const days = Math.round((startOfDayOf(now) - startOfDayOf(snap.at)) / 86_400_000);
  if (days <= 0) return "kopia: dziś";
  if (days === 1) return "kopia: wczoraj";
  return `kopia: ${days} ${pluralPl(days, ["dzień", "dni", "dni"])} temu`;
}

/** Stan kopii z dwóch znaczników: ostatniego sprawdzenia (każdy wynik) i ostatniego zapisu. */
export function snapshotState(check: { at: number; result: string } | null, last: { date: number } | null): DataStatusInput["snapshot"] {
  if (check) {
    if (check.result === "written" || check.result === "exists" || check.result === "unchanged") return { state: "ok", at: check.at };
    if (check.result === "unsupported") return { state: "unsupported" };
    if (check.result === "quota" || check.result === "error") return { state: "error" };
  }
  return last ? { state: "ok", at: last.date } : { state: "none" };
}

const SYNC_TEXT = { connected: "połączona", connecting: "łączy się", silent: "serwer nie odpowiada", offline: "czeka na sieć", error: "błąd", rekeyed: "wstrzymana" } as const;

export function dataStatusLine(s: DataStatusInput): { parts: string[]; warn: boolean } {
  const parts = [
    s.save === "error" ? "Na telefonie: błąd zapisu" : s.save === "saving" ? "Na telefonie: zapisuję…" : "Na telefonie: zapisane",
    snapshotText(s.snapshot, s.now),
  ];
  // Pusta kolejka to szum na ekranie Budowy — liczba tylko, gdy coś czeka.
  if (s.photosQueued > 0) parts.push(`zdjęcia w kolejce: ${s.photosQueued}`);
  if (s.sync) parts.push(`synchronizacja: ${SYNC_TEXT[s.sync]}`);
  if (s.offline) parts.push(s.offline);
  // Ostrzeżenie tylko, gdy dane mogą przepaść: zapis albo kopia nie przeszły, kopii nie ma od tygodnia; brak sieci,
  // przeglądarka bez kopii dziennej i pierwsze uruchomienie (sprawdzenie jeszcze nie było) to nie błąd.
  const stale = (s.snapshot.state === "ok" && startOfDayOf(s.now) - startOfDayOf(s.snapshot.at) >= 7 * 86_400_000) || s.snapshot.state === "error";
  return { parts, warn: s.save === "error" || s.sync === "error" || s.sync === "rekeyed" || stale };
}

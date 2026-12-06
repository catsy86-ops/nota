import { pluralPl } from "@/lib/plural";

/**
 * W3.1 planu „Praca w pracy”: jedna linia stanu danych na Budowie — czy to, co zapisałem, jest bezpieczne, także bez
 * zasięgu. Same istniejące dane: zapis do IndexedDB (`saveStatus`), ostatnia kopia dzienna (`kaczy.snapshot.last.v1`),
 * kolejka zdjęć (`photoQueue`) i synchronizacja (`syncTone`). Czysta funkcja — tekst i ton do testów.
 */
export interface DataStatusInput {
  save: "idle" | "saving" | "saved" | "error";
  /** Chwila ostatniej kopii dziennej; `null` — nie było. */
  snapshotAt: number | null;
  now: number;
  photosQueued: number;
  /** `null` — urządzenie nie jest w grupie synchronizacji. */
  sync: "connected" | "connecting" | "offline" | "error" | "rekeyed" | null;
}

const dayStart = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

function snapshotText(at: number | null, now: number): string {
  if (at === null) return "kopia: jeszcze nie było";
  const days = Math.round((dayStart(now) - dayStart(at)) / 86_400_000);
  if (days <= 0) return "kopia: dziś";
  if (days === 1) return "kopia: wczoraj";
  return `kopia: ${days} ${pluralPl(days, ["dzień", "dni", "dni"])} temu`;
}

const SYNC_TEXT = { connected: "połączona", connecting: "łączy się", offline: "czeka na sieć", error: "błąd", rekeyed: "wstrzymana" } as const;

export function dataStatusLine(s: DataStatusInput): { parts: string[]; warn: boolean } {
  const parts = [
    s.save === "error" ? "Na telefonie: błąd zapisu" : s.save === "saving" ? "Na telefonie: zapisuję…" : "Na telefonie: zapisane",
    snapshotText(s.snapshotAt, s.now),
    `zdjęcia w kolejce: ${s.photosQueued}`,
  ];
  if (s.sync) parts.push(`synchronizacja: ${SYNC_TEXT[s.sync]}`);
  // Ostrzeżenie tylko, gdy dane mogą przepaść: zapis nie przeszedł albo kopii nie ma od tygodnia; brak sieci to nie błąd.
  const stale = s.snapshotAt === null || dayStart(s.now) - dayStart(s.snapshotAt) >= 7 * 86_400_000;
  return { parts, warn: s.save === "error" || s.sync === "error" || s.sync === "rekeyed" || stale };
}

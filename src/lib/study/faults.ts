import { entryOldestFirst, type JournalEntry } from "./journalEntry";
import type { FaultStage } from "./journalEntry";
import { entrySiteId } from "./siteKey";
import { dateDmy } from "@/lib/dateFormat";

/**
 * P2.3 Usterki ze statusem (decyzja P-7: rozbudowany problem). Usterka to problem bez `resolved`,
 * z odpowiedzialnym, terminem i zdjęciami przed (`images`) i po naprawie (`after`).
 * Czysta logika — zapis w `yStudy.setFault`, widok w `SiteFaultsPanel`.
 */

/** Zmiana usterki z panelu; `null` w terminie i stanie kasuje pole. */
export interface FaultPatch { text?: string; owner?: string; due?: string | null; after?: string[]; stage?: FaultStage | null }

export const FAULT_STAGES: readonly { id: FaultStage | null; label: string }[] = [
  { id: null, label: "Do naprawy" }, { id: "fixing", label: "W naprawie" }, { id: "check", label: "Do sprawdzenia" },
];

/** Pierwsza linia opisu — nazwa usterki na listach. */
export const faultTitle = (f: Pick<JournalEntry, "text">): string => f.text.trim().split("\n")[0] || "bez opisu";

/** Stan usterki dla pinezki na planie (PL1): po terminie wygrywa ze stanem naprawy, bo to najpilniejsza informacja. */
export type PinFaultState = "open" | "overdue" | "fixing" | "check" | "fixed";

/** Stan po id wpisu; tylko usterki, więc pinezka połączona ze zwykłym wpisem zostaje przy swoim kolorze. */
export function pinFaultStates(journal: readonly JournalEntry[], today: string): Map<string, PinFaultState> {
  const out = new Map<string, PinFaultState>();
  for (const e of journal) {
    if (e.kind !== "problem") continue;
    out.set(e.id, e.resolved !== undefined ? "fixed" : faultStatus(e, today) === "overdue" ? "overdue" : e.faultStage ?? "open");
  }
  return out;
}

/** „w naprawie od 23.12.2026” */
export function faultStageText(e: Pick<JournalEntry, "faultStage" | "faultStageAt">): string {
  if (!e.faultStage) return "do naprawy";
  return `${e.faultStage === "fixing" ? "w naprawie" : "do sprawdzenia"}${e.faultStageAt ? ` od ${dateDmy(e.faultStageAt)}` : ""}`;
}

type FaultStatus = "open" | "overdue" | "no-date";

/** Otwarte usterki jednej budowy, od najstarszej. */
export function openFaults(journal: readonly JournalEntry[], siteId: string): JournalEntry[] {
  return journal
    .filter((e) => e.kind === "problem" && e.resolved === undefined && entrySiteId(e) === siteId)
    .sort(entryOldestFirst);
}

/** Naprawione usterki budowy, od ostatnio naprawionej. */
export function fixedFaults(journal: readonly JournalEntry[], siteId: string): JournalEntry[] {
  return journal
    .filter((e) => e.kind === "problem" && e.resolved !== undefined && entrySiteId(e) === siteId)
    .sort((a, b) => b.resolved! - a.resolved! || a.id.localeCompare(b.id));
}

/** Status terminu względem dnia `today` (`YYYY-MM-DD`). Brak terminu nie jest przeterminowany. */
export function faultStatus(e: Pick<JournalEntry, "due">, today: string): FaultStatus {
  if (!e.due) return "no-date";
  return e.due < today ? "overdue" : "open";
}

/** Ile dni zostało do terminu (ujemne = po terminie); `null` bez terminu. */
export function daysToDue(due: string | undefined, today: string): number | null {
  if (!due) return null;
  const [y, m, d] = due.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86_400_000);
}

import { dniPl, pluralPl } from "@/lib/plural";
import { REMINDER_ORDER_DAYS, REMINDER_PROBLEM_DAYS, REMINDER_QUOTE_DAYS, type StudyReminder } from "./reminders";

/**
 * Terminy z Praca na Dziś i w Terminach — tylko do odczytu, z odnośnikiem do Pracy.
 * Bierze gotowe przypomnienia z `studyReminders` i zostawia to, co ma termin:
 * umówione zlecenie, serwis, zamówienia bez dostawy, otwarte problemy, wyceny bez odpowiedzi klienta, koniec gwarancji. Protokół próby (`no-test`)
 * to przypomnienie do dziennika, nie termin, więc tu go nie ma.
 */

interface StudyDueRow {
  key: string;
  kind: "job" | "service" | "delivery" | "order" | "problems" | "test" | "quote" | "warranty";
  title: string;
  /** Pozycje (np. nazwy kształtek) albo krótki opis; pusty, gdy nie ma czego podać. */
  detail: string;
  /** Budowa, której dotyczy wiersz; `null` dla problemów (są w całym dzienniku). */
  siteId: string | null;
}

/** Wiersz każdego rodzaju przypomnienia; `null` = celowo bez wiersza. Nowy rodzaj bez wpisu tutaj nie przejdzie typów. */
const DUE_ROW: { [K in StudyReminder["kind"]]: ((r: Extract<StudyReminder, { kind: K }>) => StudyDueRow) | null } = {
  "job-today": (r) => ({ key: `job:${r.siteId}`, kind: "job", title: `Zlecenie dziś, ${r.time}: ${r.site}`, detail: "", siteId: r.siteId }),
  "service-due": (r) => ({ key: `service:${r.siteId}`, kind: "service", title: `Serwis: ${r.site}`, detail: r.items.join(", "), siteId: r.siteId }),
  "delivery-today": (r) => ({ key: `delivery:${r.siteId}`, kind: "delivery", title: `Dostawa dziś: ${r.site}`, detail: r.items.join(", "), siteId: r.siteId }),
  "late-order": (r) => ({
    key: `order:${r.siteId}`,
    kind: "order",
    title: `Zamówienie bez dostawy: ${r.site}`,
    detail: `${r.items.join(", ")} — zamówione ponad ${REMINDER_ORDER_DAYS} dni temu`,
    siteId: r.siteId,
  }),
  "quote-silent": (r) => ({
    key: `quote:${r.siteId}`,
    kind: "quote",
    title: `Wycena bez odpowiedzi: ${r.site}`,
    detail: `wysłana ${dniPl(r.days)} temu (ponad ${REMINDER_QUOTE_DAYS}) — zadzwoń do klienta`,
    siteId: r.siteId,
  }),
  "warranty-expiring": (r) => ({ key: `warranty:${r.siteId}`, kind: "warranty", title: `Koniec gwarancji: ${r.site}`, detail: `za ${dniPl(r.daysLeft)}`, siteId: r.siteId }),
  "pre-cover-test": (r) => ({ key: `test:${r.siteId}`, kind: "test", title: `Próba przed zakryciem: ${r.site}`, detail: "instalacja odhaczona, a protokołu próby nie ma", siteId: r.siteId }),
  "stale-problems": (r) => ({
    key: "problems",
    kind: "problems",
    title: `${r.count} ${pluralPl(r.count, ["otwarty problem", "otwarte problemy", "otwartych problemów"])}`,
    detail: `dłużej niż ${REMINDER_PROBLEM_DAYS} dni — w Dzienniku`,
    siteId: null,
  }),
  "no-test": null,
};

export function studyDueRows(reminders: readonly StudyReminder[]): StudyDueRow[] {
  return reminders.flatMap((r) => {
    const row = DUE_ROW[r.kind] as ((r: StudyReminder) => StudyDueRow) | null;
    return row ? [row(r)] : [];
  });
}

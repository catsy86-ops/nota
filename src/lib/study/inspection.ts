import { isMeasureDay, type MeasureHead } from "./measure";
import { dayKeyDmy } from "@/lib/dateFormat";
import { addServiceCall, closeServiceCall, serviceDayKey, type ServiceCall } from "./service";

/**
 * Następny przegląd instalacji elektrycznej po podpisanym protokole pomiarów (E8). To zwykłe zgłoszenie serwisu
 * (`service.ts`) z rozpoznawalnym id — przypomnienia, Kalendarz i push działają bez drugiego mechanizmu.
 * Podstawa: art. 62 ust. 1 pkt 2 Prawa budowlanego — kontrola okresowa co najmniej raz na 5 lat, z badaniem instalacji
 * elektrycznej. Aplikacja tylko proponuje dzień; nie orzeka o stanie instalacji ani o tym, czy kontrola jest potrzebna wcześniej.
 */

export const INSPECTION_YEARS = 5;
export const INSPECTION_TEXT = "Przegląd instalacji elektrycznej";
const ID_PREFIX = "przeglad-";

/** Dzień, od którego liczy się 5 lat: data pomiarów, a bez niej dzień podpisu. `null` = protokół niepodpisany. */
export const inspectionBase = (head: MeasureHead): string | null =>
  head.signature ? head.date ?? serviceDayKey(head.signature.at) : null;

/** Ten sam dzień za 5 lat; 29 lutego → 28 lutego, bo „co najmniej raz na 5 lat” nie może wypaść po terminie. */
export function suggestedInspection(base: string): string {
  const [y, m, d] = base.split("-").map(Number);
  const year = y + INSPECTION_YEARS;
  const last = new Date(year, m, 0).getDate();
  return [year, String(m).padStart(2, "0"), String(Math.min(d, last)).padStart(2, "0")].join("-");
}

const openInspection = (c: ServiceCall) => c.id.startsWith(ID_PREFIX) && c.done === undefined;

/**
 * Otwarty przegląd zaplanowany po tych pomiarach. Poprawienie daty w protokole nie proponuje drugiego. Przegląd dodany,
 * zanim zrobiono te pomiary, pochodzi z poprzedniego protokołu: właśnie się odbył, także gdy zmierzono przed terminem.
 */
export const plannedInspection = (calls: readonly ServiceCall[], base: string): ServiceCall | undefined =>
  calls.find((c) => openInspection(c) && c.due !== undefined && c.due > base && serviceDayKey(c.at) >= base);

/** Czy zaplanowanie następnego przeglądu zamknie poprzedni. */
export const closesInspection = (calls: readonly ServiceCall[], base: string): boolean => !plannedInspection(calls, base) && calls.some(openInspection);

/**
 * Dodaje przegląd albo zmienia termin zaplanowanego. Id wynika z daty pomiarów, więc powtórne stuknięcie i drugi
 * telefon trafiają w to samo zgłoszenie. Przegląd z poprzedniego protokołu zamyka się jako zrobiony. `null` = zły dzień albo pełna lista zgłoszeń.
 */
export function planInspection(calls: readonly ServiceCall[], base: string, due: string, now: number): ServiceCall[] | null {
  if (!isMeasureDay(due) || due <= base) return null;
  const planned = plannedInspection(calls, base);
  if (planned) return calls.map((c) => (c.id === planned.id ? { ...c, due } : c));
  const id = `${ID_PREFIX}${base}`;
  // Załatwiony przegląd z tą samą datą zostaje w historii, nowy dostaje wtedy własne id.
  const before = calls.filter(openInspection).reduce<ServiceCall[]>((list, c) => closeServiceCall(list, c.id, `Pomiary ${dayKeyDmy(base)}`, now), [...calls]);
  const next = addServiceCall(before, INSPECTION_TEXT, due, now, calls.some((c) => c.id === id) ? `${ID_PREFIX}${crypto.randomUUID().slice(0, 13)}` : id);
  return next.length > calls.length ? next : null;
}

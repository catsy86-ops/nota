import { PRACA } from "@/lib/storage/names";
import { createPersistedStore } from "@/lib/persistedStore";
import { tradePrefsStore, useTradePrefs } from "./tradePrefs";
import { BASE_TRADE } from "./trades/registry";

/**
 * Zapamiętana zakładka działu Praca (na tym urządzeniu — telefon i komputer
 * służą do czego innego). Bez zapisu: telefon zaczyna od „Budowy” (bieżąca budowa i trzy duże
 * przyciski, plan B2.1), komputer od Quizu.
 *
 * Pasek zakładek ma pięć pozycji: Budowa, Dziennik, Klienci, Plany i Nauka. „Nauka” grupuje Quiz, Tablicę
 * i Listę kontrolną (podzakładki); zapamiętana jest zawsze zakładka najniższego poziomu.
 */
const STUDY_TABS = ["site", "quiz", "board", "list", "journal", "plans", "clients"] as const;
type StudyTab = (typeof STUDY_TABS)[number];

/** Zakładki zgrupowane pod „Nauką”. */
export const LEARN_TABS: readonly string[] = ["quiz", "board", "list"];
/** Pozycja głównego paska dla zakładki: Quiz, Tablica i Lista to „learn”. */
export const studyTabGroup = (tab: string): string => (LEARN_TABS.includes(tab) ? "learn" : tab);
export const STUDY_TAB_KEY = PRACA.tab;

/**
 * Zakładka z adresu: `/praca?zakladka=plany`. Plany są zakładką Pracy (2026-11-05), więc `go("plans")`, paleta,
 * skrót `g r` i stary adres `/plany` prowadzą tutaj. Praca zdejmuje parametr po otwarciu zakładki.
 */
export const STUDY_TAB_PARAM = "zakladka";
export const PLANS_TAB_VALUE = "plany";

/** Kartoteka klientów: `/praca?zakladka=klienci&klient=<id>` otwiera zakładkę i kartę klienta (paleta poleceń, plan wycen 2.5). */
export const CLIENTS_TAB_VALUE = "klienci";
export const CLIENT_PARAM = "klient";
export const clientUrl = (clientId: string): string => `/praca?${STUDY_TAB_PARAM}=${CLIENTS_TAB_VALUE}&${CLIENT_PARAM}=${encodeURIComponent(clientId)}`;

export function readStudyTab(phone: boolean): StudyTab {
  try {
    const v = localStorage.getItem(STUDY_TAB_KEY);
    if (v && (STUDY_TABS as readonly string[]).includes(v)) return v as StudyTab;
  } catch {
    /* prywatne okno — domyślna */
  }
  return phone ? "site" : "quiz";
}

export function writeStudyTab(tab: string): void {
  if (!(STUDY_TABS as readonly string[]).includes(tab)) return;
  try {
    localStorage.setItem(STUDY_TAB_KEY, tab);
  } catch {
    /* bez zapisu — następnym razem domyślna */
  }
}

/**
 * D-2 (`docs-zrobione/plan-praca-w-pracy-2026-12-06.md`, W2.4): Nauka do ukrycia jak Plany — kto używa Pracy tylko na budowie,
 * ma trzy–cztery zakładki mieszczące się na telefonie. Ukryta Nauka chowa też licznik tematów w Dzienniku i powtórki
 * na Dziś; postęp i pytania zostają. Domyślnie widoczna. Zapis na tym urządzeniu.
 */
export const learnShownStore = createPersistedStore<boolean>(PRACA.learnShown, true, {
  merge: (defaults, stored) => (typeof stored === "boolean" ? stored : defaults),
});
/** Materiał Nauki jest o hydraulice: bez tej branży (Ustawienia → Praca) zakładka znika, a wybór i postęp zostają. */
const learnTrade = (on: readonly string[]) => on.includes(BASE_TRADE);
export const useLearnTrade = () => learnTrade(useTradePrefs().on);
export function useLearnShown(): boolean {
  const chosen = learnShownStore.use();
  return useLearnTrade() && chosen;
}
export const learnShownNow = () => learnShownStore.get() && learnTrade(tradePrefsStore.get().on);

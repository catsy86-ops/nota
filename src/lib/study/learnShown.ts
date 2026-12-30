import { PRACA } from "@/lib/storage/names";
import { createPersistedStore } from "@/lib/persistedStore";

/**
 * D-2 (`docs-zrobione/plan-praca-w-pracy-2026-12-06.md`, W2.4): Nauka do ukrycia jak Plany — kto używa Pracy tylko na budowie,
 * ma trzy–cztery zakładki mieszczące się na telefonie. Ukryta Nauka chowa też licznik tematów w Dzienniku i powtórki
 * na Dziś; postęp i pytania zostają. Domyślnie widoczna. Zapis na tym urządzeniu. Osobny plik, bo czyta go start
 * aplikacji (`lib/purpose.ts`), a rejestr branż z `tab.ts` nie ma wchodzić do paczki startowej.
 */
export const learnShownStore = createPersistedStore<boolean>(PRACA.learnShown, true, {
  merge: (defaults, stored) => (typeof stored === "boolean" ? stored : defaults),
});

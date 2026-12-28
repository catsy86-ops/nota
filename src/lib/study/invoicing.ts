import { createPersistedStore } from "@/lib/persistedStore";
import { PRACA } from "@/lib/storage/names";

/**
 * „Wystawiam faktury” (Ustawienia → Ogólne → Praca). Wyłączone chowa przyciski i karty do wystawiania; niczego nie
 * usuwa. Wystawione już faktury zostają dostępne, a lista „Do wgrania do KSeF” też, bo to obowiązek z dokumentu,
 * który istnieje. Domyślnie włączone, jak dotąd.
 */
const store = createPersistedStore<boolean>(PRACA.invoicing, true, {
  merge: (def, stored) => (typeof stored === "boolean" ? stored : def),
});
export const useInvoicing = () => store.use();
export const getInvoicing = () => store.get();
export const setInvoicing = (on: boolean) => store.set(on);

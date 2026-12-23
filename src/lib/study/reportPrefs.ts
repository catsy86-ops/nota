import { createPersistedStore } from "@/lib/persistedStore";
import { PRACA } from "@/lib/storage/names";

/** PR5: czy raport i paczka ZIP mają linki do map przy wpisach z lokalizacją. Domyślnie tak, na tym urządzeniu. */
export const reportGeoStore = createPersistedStore<boolean>(PRACA.reportGeo, true, {
  merge: (def, stored) => (typeof stored === "boolean" ? stored : def),
});

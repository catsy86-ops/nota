import { createPersistedStore } from "@/lib/persistedStore";
import { isStoreBuild } from "@/lib/native/platform";
import { PRACA } from "@/lib/storage/names";

/**
 * P2.6 Pogoda we wpisach — domyślnie wyłączona (PB-2): włączenie wysyła zaokrąglone współrzędne budów do Open-Meteo.
 * Na urządzeniu, jak „Jesteś przy budowie”.
 */
const weatherStore = createPersistedStore<boolean>(PRACA.weather, false, {
  merge: (def, stored) => (typeof stored === "boolean" ? stored : def),
});

export const setWeatherOn = (on: boolean) => weatherStore.set(on);
/** W wersji z Google Play zawsze wyłączona: darmowe Open-Meteo jest tylko do użytku niekomercyjnego. Zapisany wybór zostaje. */
export const useWeatherOn = (): boolean => {
  const on = weatherStore.use();
  return on && !isStoreBuild();
};

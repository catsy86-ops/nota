import { createPersistedStore } from "@/lib/persistedStore";
import { PRACA } from "@/lib/storage/names";

/**
 * P2.6 Pogoda we wpisach — domyślnie wyłączona (PB-2): włączenie wysyła zaokrąglone współrzędne budów do Open-Meteo.
 * Na urządzeniu, jak „Jesteś przy budowie”.
 */
export const weatherStore = createPersistedStore<boolean>(PRACA.weather, false, {
  merge: (def, stored) => (typeof stored === "boolean" ? stored : def),
});

export const setWeatherOn = (on: boolean) => weatherStore.set(on);
export const useWeatherOn = () => weatherStore.use();

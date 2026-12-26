import { createPersistedStore } from "@/lib/persistedStore";
import { POWLOKA } from "@/lib/storage/names";

/**
 * Tani znacznik „na dysku są fragmenty nagrania”. Jedyna część odzyskiwania w paczce startowej: bez znacznika start
 * nie otwiera bazy fragmentów ani nie pobiera kodu odzyskiwania. Nie przez `storage/keys.ts`: rejestr kluczy
 * dokłada do startu ponad 1 KB, a limit paczki jest wykorzystany.
 */
const store = createPersistedStore<boolean>(POWLOKA.voicePending, false, { merge: (_defaults, stored) => stored === true });

export const voicePending = (): boolean => store.get();
export const markVoicePending = (): void => store.set(true);
export const clearVoicePending = (): void => store.set(false);

import { isPackagedApp } from "@/lib/native/platform";

/** Adres produkcyjny aplikacji w sieci. */
export const PUBLIC_ORIGIN = "https://notkii.vercel.app";

/** Początek linków wysyłanych innym: w APK strona działa pod `https://localhost`, na komputerze pod `app://notki`, których odbiorca nie otworzy. */
export function publicOrigin(): string {
  return isPackagedApp() ? PUBLIC_ORIGIN : window.location.origin;
}

/** Stały adres najnowszego wydania: plik na GitHub Releases musi się zawsze nazywać `notki.apk`. */
export const APK_URL = "https://github.com/catsy86-ops/nota/releases/latest/download/notki.apk";
/** Aplikacja na komputer (Windows): stała nazwa pliku z `desktop/build.mjs`. Każde wydanie musi mieć oba pliki. */
export const DESKTOP_FILE = "notki-komputer.exe";
export const DESKTOP_URL = `https://github.com/catsy86-ops/nota/releases/latest/download/${DESKTOP_FILE}`;
/** Opis najnowszego wydania (publiczny, bez logowania). Tag ma postać `v` + `APP_VERSION`. */
export const APK_LATEST_API = "https://api.github.com/repos/catsy86-ops/nota/releases/latest";

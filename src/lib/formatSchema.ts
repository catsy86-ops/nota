import { APP_VERSION } from "@/content/changelog";

/**
 * Numer zmian formatu danych (plan Ustawień 2.1). Rośnie, gdy zmienia się kształt danych (Praca, Ćwiczenia,
 * Terminy, Skarbiec). Urządzenia ogłaszają go w awareness; nowego formatu nie zapisuje się, dopóki wszystkie
 * widziane urządzenia go znają (`canWriteSchema`).
 * 3 — `clean*` zachowuje nieznane pola i zna minimalną wersję czytelnika `v` (Z-17.3); tylko do ostrzeżenia
 * `olderDevices`, nie bramka zapisu.
 * 4 — pliki skarbca (K6.3): manifest `files` w szyfrogramie notatki i żeton `v3`. Wersje ze schematem 3 nie znają
 * `v3`, więc bramka plików wymaga 4 (przegląd K6.3, H-1).
 * 5 — aliasy i pola własne notatki prywatnej w szyfrogramie (`fields`). Wersje ze schematem 4 przenoszą je przy edycji,
 * ale gubią przy zdjęciu blokady.
 */
export const SCHEMA_VERSION = 5;

export interface DeviceSchema {
  /** Wersja aplikacji (np. „2026.10.26”); brak u urządzeń sprzed tej zmiany. */
  version?: string;
  /** Numer formatu; brak = urządzenie sprzed tej zmiany, traktowane jak `0`. */
  schema?: number;
}

/** Dane, które każde urządzenie ogłasza w awareness. */
export function localDeviceSchema(): { version: string; schema: number } {
  return { version: APP_VERSION, schema: SCHEMA_VERSION };
}

/** Czy wszystkie widziane urządzenia znają format `required` (więc można go zapisać). */
export function canWriteSchema(required: number, devices: readonly DeviceSchema[]): boolean {
  return devices.every((d) => (d.schema ?? 0) >= required);
}

/** Urządzenia z niższym numerem formatu niż ten w aplikacji — im część danych może być niewidoczna. */
export function olderDevices<T extends DeviceSchema>(devices: readonly T[], current: number = SCHEMA_VERSION): T[] {
  return devices.filter((d) => (d.schema ?? 0) < current);
}

/** Źródło listy widzianych urządzeń: podpina je `yjsSync` (bez importu w drugą stronę). */
let deviceSource: () => readonly DeviceSchema[] = () => [];
export function setDeviceSource(fn: () => readonly DeviceSchema[]): void {
  deviceSource = fn;
}

/** Urządzenia z rejestru w dokumencie widziane w ostatnich 30 dniach (D4.1); podpina je `yjsSync` tylko przy grupie. */
type RegistryDevice = DeviceSchema & { at?: number };
let registrySource: () => readonly RegistryDevice[] = () => [];
export function setRegistrySource(fn: () => readonly RegistryDevice[]): void {
  registrySource = fn;
}

/**
 * Czy można zapisać format `required` (D4.2): wszystkie urządzenia obecne w awareness **oraz** z rejestru widziane
 * w ostatnich 30 dniach muszą go znać. Bez grupy synchronizacji (jedno urządzenie) odpowiedź to „tak” — oba źródła
 * są wtedy puste. Urządzenia sprzed D4.1 nie wpisują się do rejestru, więc przez 30 dni od wdrożenia D4.1 nie
 * podnosimy `SCHEMA_VERSION` jako bramki zapisu.
 */
export function writeFormatAllowed(required: number): boolean {
  return canWriteSchema(required, [...deviceSource(), ...registrySource()]);
}

/**
 * Czy każde inne urządzenie z rejestru zgłosiło się po chwili `at` (z godziną zapasu na różnicę zegarów). Zgłoszenie
 * dociera razem z jego wcześniejszymi zmianami, więc równoległy zapis sprzed `at` jest już w dokumencie. Bez grupy: tak.
 */
export function othersSeenSince(at: number): boolean {
  return registrySource().every((d) => (d.at ?? 0) > at + 3_600_000);
}

/** Numer formatu, od którego metadane notatki prywatnej (kolor, folder, rodzic, ikona) są w szyfrogramie (V-3, krok 3). */
export const METADATA_IN_CIPHERTEXT_SCHEMA = 2;

/** Numer formatu, od którego notatka prywatna może mieć pliki skarbca (manifest `files`, żeton v3; K6.3, §4.5). */
export const VAULT_FILES_SCHEMA = 4;

/**
 * Numer formatu, od którego aliasy i pola własne notatki prywatnej są w szyfrogramie (`fields`). Wersje ze schematem 4
 * przy zdjęciu blokady odkładają je do `futureContent` i gubią z notatki.
 */
export const PRIVATE_FIELDS_SCHEMA = 5;

/**
 * Deklaracje z awareness są od innych urządzeń w grupie, więc nie ufamy im bezwarunkowo (przegląd V-3, punkt 2).
 * Numer formatu musi być całkowitym, rozsądnym numerem; inaczej traktujemy go jak brak deklaracji (`undefined` →
 * urządzenie liczone jak sprzed zmiany), co jest zachowawcze: taka bramka blokuje nowy format, nie wymusza go.
 */
export const MAX_SCHEMA_CLAIM = 1000;
export function cleanSchemaClaim(raw: unknown): number | undefined {
  return typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw <= MAX_SCHEMA_CLAIM ? raw : undefined;
}

/** Wersja aplikacji z deklaracji: tylko krótki napis (inaczej brak). */
export function cleanVersionClaim(raw: unknown): string | undefined {
  return typeof raw === "string" && raw.length > 0 && raw.length <= 32 ? raw : undefined;
}

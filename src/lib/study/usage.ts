/**
 * Lokalny licznik użycia funkcji Pracy (plan B0.1). Tylko na tym telefonie: nie trafia do Yjs, kopii
 * ani sieci. Zapisuje nazwę funkcji, liczbę użyć i moment ostatniego — bez treści wpisów.
 * Służy do decyzji „co schować, co wysunąć” (plan Pracy na budowie, B2.2).
 */
import { useEffect } from "react";
import { PRACA } from "@/lib/storage/names";

export const USAGE_KEY = PRACA.usage;
const MAX_FEATURES = 60;
const NAME_RE = /^[a-z0-9][a-z0-9.-]{0,39}$/;
const DAY_MS = 86_400_000;

export interface UsageStat { n: number; last: number }
export type UsageMap = Record<string, UsageStat>;

/** Czyta licznik; uszkodzony zapis albo nieznany kształt daje pusty wynik. */
export function readUsage(): UsageMap {
  try {
    const raw = JSON.parse(localStorage.getItem(USAGE_KEY) ?? "{}") as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out: UsageMap = {};
    for (const [k, v] of Object.entries(raw)) {
      if (!NAME_RE.test(k) || !v || typeof v !== "object") continue;
      const { n, last } = v as Partial<UsageStat>;
      if (typeof n === "number" && Number.isFinite(n) && n > 0 && typeof last === "number" && Number.isFinite(last)) out[k] = { n: Math.floor(n), last };
    }
    return out;
  } catch {
    return {};
  }
}

/** Zlicza jedno użycie funkcji. Nigdy nie rzuca (tryb prywatny, brak miejsca). */
export function trackUse(feature: string, now = Date.now()): void {
  if (!NAME_RE.test(feature)) return;
  try {
    const map = readUsage();
    const cur = map[feature];
    map[feature] = { n: (cur?.n ?? 0) + 1, last: now };
    const keys = Object.keys(map);
    if (keys.length > MAX_FEATURES) {
      for (const k of keys.sort((a, b) => map[a].last - map[b].last).slice(0, keys.length - MAX_FEATURES)) delete map[k];
    }
    localStorage.setItem(USAGE_KEY, JSON.stringify(map));
  } catch {
    /* licznik jest dodatkiem */
  }
}

/** Liczy użycie za każdym razem, gdy `active` zmienia się na prawdę (otwarcie okna, wejście w zakładkę). */
export function useTrackUse(feature: string, active: boolean): void {
  useEffect(() => {
    if (active) trackUse(feature);
  }, [feature, active]);
}

interface UsageRow { feature: string; n: number; last: number; idle: boolean }

/** Wiersze od najczęściej używanych; `idle` = ostatnie użycie starsze niż `idleDays`. */
export function usageRows(map: UsageMap, now = Date.now(), idleDays = 30): UsageRow[] {
  return Object.entries(map)
    .map(([feature, s]) => ({ feature, n: s.n, last: s.last, idle: now - s.last > idleDays * DAY_MS }))
    .sort((a, b) => b.n - a.n || a.feature.localeCompare(b.feature));
}

/**
 * Znane liczone funkcje z nazwami dla ludzi (W0.3 planu „Praca w pracy”): raport pokazuje też te z zerem, bo miarą
 * tygodnia jest „żadna codzienna funkcja nie ma zera”. Nowy `trackUse` — dopisz tu nazwę.
 */
export const USAGE_FEATURES: Readonly<Record<string, string>> = {
  "zakladka-site": "Zakładka Budowa",
  "zdjecie-budowa": "Zdjęcie z ekranu Budowa",
  "wpis-glosem-budowa": "Wpis głosem z ekranu Budowa",
  "brak-budowa": "Brak z ekranu Budowa",
  "usterka-budowa": "Usterka z ekranu Budowa",
  "godziny-budowa": "Godziny z ekranu Budowa",
  wpis: "Wpis z budowy",
  "jak-ostatnio": "Materiał „Jak ostatnio”",
  "karta-budowy": "Karta budowy",
  "zacznij-dzien": "Zacznij dzień",
  "zakoncz-dzien": "Zakończ dzień",
  raport: "Raport dnia / tygodnia",
  "zakladka-journal": "Zakładka Dziennik",
  "zakladka-clients": "Zakładka Klienci",
  "zakladka-plans": "Zakładka Plany",
  "zakladka-quiz": "Zakładka Quiz",
  "zakladka-board": "Zakładka Tablica",
  "zakladka-list": "Zakładka Lista",
  "zdjecia-z-dnia": "Zdjęcia z dnia",
  "zamowienie-hurtownia": "Zamówienie do hurtowni",
  auto: "Materiał w aucie",
  kalkulatory: "Kalkulatory",
  wysokosci: "Wysokości podejść",
  poziomica: "Poziomica / spadek",
  zlecenia: "Zlecenia własne",
  "paczka-budowy": "Wyślij budowę",
  "podpis-klienta": "Podpis klienta",
  faktura: "Faktura",
  kilometrowka: "Kilometrówka",
  "eksport-ksiegowa": "Eksport dla księgowej",
  statystyki: "Statystyki",
  "streszczenie-ai": "Streszczenie AI",
  nfc: "Naklejka NFC",
  przewodnik: "Przewodnik Pracy",
  "przyklad-budowa": "Przykładowa budowa",
  "budowa-pierwsza": "Pierwsza budowa",
  "branza-przelacz": "Przełączenie branży",
};

export const usageLabel = (feature: string): string => USAGE_FEATURES[feature] ?? feature;

/** Znane funkcje bez ani jednego użycia, w kolejności listy. */
export function unusedFeatures(map: UsageMap): string[] {
  return Object.keys(USAGE_FEATURES).filter((f) => !map[f]);
}

export function usageReportLines(map: UsageMap, now = Date.now()): string[] {
  const rows = usageRows(map, now);
  const unused = unusedFeatures(map);
  if (!rows.length) return ["brak"];
  return [
    ...rows.map((r) => `${r.feature}: ${r.n}x, ostatnio ${new Date(r.last).toISOString().slice(0, 10)}${r.idle ? " (nieużywane od 30 dni)" : ""}`),
    ...(unused.length ? [`0x: ${unused.join(", ")}`] : []),
  ];
}

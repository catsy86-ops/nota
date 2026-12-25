import { formatZlAuto } from "@/lib/format/money";

/**
 * Jednostki w cenniku i wycenie (B3 planu `docs/plan-praca-branze-2026-12-24.md`). Pole jest dowolnym tekstem — listy
 * to tylko podpowiedzi. Limit jak w pozycji wyceny (`QUOTE_UNIT_MAX`), żeby jednostka z cennika przeszła bez skracania.
 */
export const UNIT_MAX = 8;

/** Robocizna: za co się płaci. Brak jednostki = za usługę. */
export const WORK_UNITS = ["pkt", "szt.", "m²", "m", "m³", "h", "kpl."] as const;
export const MATERIAL_UNITS = ["szt.", "m", "m²", "m³", "kg", "l", "opak."] as const;

/** Jednostka wpisana ręcznie: „m2” i „m^3” z klawiatury telefonu → „m²”, „m³”. */
export function tidyUnit(raw: string): string {
  const t = raw.replace(/\s+/g, " ").trim();
  const power = /^m\s?\^?([23])$/i.exec(t);
  return power ? (power[1] === "2" ? "m²" : "m³") : t.slice(0, UNIT_MAX).trimEnd();
}

/** „25 zł/m²”; bez jednostki samo „350 zł”. */
export const priceWithUnit = (price: number, unit?: string): string => `${formatZlAuto(price)}${unit ? `/${unit}` : ""}`;

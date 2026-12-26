import { pluralPl } from "@/lib/plural";
import type { SiteStage } from "./stages";
import type { WaterPoint } from "./points";
import { tradePack } from "./trades/registry";
import type { TradeId } from "./trades/types";

/**
 * P1.1 Główna akcja zakładki Budowa — jedna, zależna od pory dnia i stanu budowy. Czysta funkcja: widok
 * (`SiteHome.tsx`) podaje stan, tu tylko decyzja. Kolejność reguł:
 * 1. Następny etap to „Zakrycie instalacji”, a punkty po podejściu nie mają zdjęcia → zdjęcia przed zakryciem
 *    (później nie da się ich zrobić).
 * 2. Wyjście z budowy zapisane albo po 15:00 z dzisiejszym wpisem lub wejściem → „Zakończ dzień”.
 * 3. Rano bez zapisanego wejścia → „Zacznij dzień na …”.
 * 4. W trakcie dnia → „Zrób zdjęcie”.
 */

export type NextActionKind = "cover-photos" | "end-day" | "start-day" | "photo";

export interface NextAction {
  kind: NextActionKind;
  label: string;
  /** Jedno zdanie pod przyciskiem: dlaczego teraz ta akcja. */
  detail: string;
}

export interface NextActionInput {
  siteName: string;
  /** Godzina lokalna 0–23. */
  hour: number;
  /** Wejście i wyjście z budowy dziś (lista przed wejściem, `entryCheck`). */
  record?: { at?: number; leftAt?: number };
  /** Wpisy tej budowy z dziś. */
  entriesToday: number;
  stages: readonly SiteStage[];
  points: readonly WaterPoint[];
  /** Punkty, które mają zdjęcie (id punktu, `latestPointPhotos`). */
  pointsWithPhoto: ReadonlySet<string>;
  /** Branża budowy — mówi, co fotografować przed zakryciem. */
  trade?: TradeId;
}

const END_DAY_HOUR = 15;
const COVER_STAGE = "zakrycie";

/** Punkty po podejściu bez zdjęcia — do zrobienia przed zakryciem. */
export function pointsMissingPhoto(points: readonly WaterPoint[], withPhoto: ReadonlySet<string>): number {
  return points.filter((p) => p.steps.podejscie !== undefined && !withPhoto.has(p.id)).length;
}

export function nextAction(s: NextActionInput): NextAction {
  const next = s.stages.find((st) => st.done === undefined);
  const missing = next?.id === COVER_STAGE ? pointsMissingPhoto(s.points, s.pointsWithPhoto) : 0;
  const left = s.record?.leftAt !== undefined;
  if (missing > 0 && !left) {
    return { kind: "cover-photos", label: `${missing} ${pluralPl(missing, ["punkt", "punkty", "punktów"])} bez zdjęcia`, detail: `Następny etap to zakrycie — ${tradePack(s.trade).points.photoHint}.` };
  }
  if (left || (s.hour >= END_DAY_HOUR && (s.entriesToday > 0 || s.record?.at !== undefined))) {
    return { kind: "end-day", label: "Zakończ dzień", detail: "Wyjście i godziny, raport dla szefa, braki do hurtowni i kopia — w 4 krokach." };
  }
  if (s.record?.at === undefined && s.hour < END_DAY_HOUR && s.entriesToday === 0) {
    return { kind: "start-day", label: `Zacznij dzień na ${s.siteName}`, detail: "Zapisze wejście na budowę — od niego liczą się godziny." };
  }
  return { kind: "photo", label: "Zrób zdjęcie", detail: "Zdjęcie trafi do dziennika tej budowy jako wpis z dziś." };
}

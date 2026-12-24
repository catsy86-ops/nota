import type { CheckItem } from "../entryCheck";
import type { Kit } from "../kits";
import type { PointSide, PointStep } from "../points";
import type { SiteStage } from "../stages";
import type { StageTemplate } from "../stageTemplates";

/**
 * Paczka branży (B1 planu `docs/plan-praca-branze-2026-12-24.md`): cała treść Pracy zależna od zawodu, bez logiki.
 * Logika (`stages.ts`, `points.ts`, `kits.ts`…) czyta ją przez `tradePack()`. Tu i w plikach paczek tylko
 * `import type` z modułów logiki — zwykły import zamknąłby cykl.
 */
export type TradeId = "hydraulik";

export interface PointType {
  id: string;
  label: string;
  sides: PointSide[];
  /** Wysokość podejścia wody [cm] ze standardu G-HEAT (`HEIGHTS` w `content.ts`); `null` = brak w materiale. */
  height: number | null;
}

interface RoomTemplate {
  id: string;
  name: string;
  /** Punkty dodawane razem z pomieszczeniem (`PointType.id`). */
  types: string[];
}

/** Kalkulatory, które umie pokazać `CalculatorsSheet.tsx`. */
export type CalculatorId = "slope" | "water-test" | "volume" | "expansion" | "pressure" | "threads";

/** Tytuł protokołu odbioru: całej budowy i części pomieszczeń. */
interface HandoverTitle {
  whole: string;
  partial: string;
}

/** Przykłady w polach („np. …”, „Szukaj: …”): sama treść, bez „np.” — resztę zdania dopisuje ekran. */
interface TradeExamples {
  journalSearch: string;
  checklistSearch: string;
  checklistItem: string;
  topic: string;
  stage: string;
  stageCheck: string;
  stagePhoto: string;
  photoCaption: string;
  planItem: string;
  problemSolution: string;
  decision: string;
  extraWork: string;
  serviceCall: string;
  serviceDone: string;
  shortage: string;
  /** Pozycja liczona w sztukach i pozycja liczona w metrach. */
  vanPiece: string;
  vanLength: string;
  kit: string;
  pattern: string;
  pointType: string;
  jobName: string;
  jobScope: string;
  jobScopeMore: string;
  laborItem: string;
  laborPrice: string;
  materialItem: string;
  quoteTemplate: string;
}

export interface TradePack {
  /** Etapy budowy bez własnej listy, w kolejności robót. */
  stages: readonly SiteStage[];
  /** Listy i zdjęcia etapu po `SiteStage.id`. Etap odbioru ma w każdej branży id `odbior` — z niego jest lista w protokole. */
  stageTemplates: Readonly<Record<string, StageTemplate>>;
  /** Słowo w nazwie etapu własnego (bez ogonków) → klucz `stageTemplates`; pierwsze trafienie wygrywa. */
  stageWords: readonly (readonly [word: string, template: string])[];
  /** Lista przed wejściem na budowę. */
  entryCheck: readonly CheckItem[];
  points: {
    /** Ostatni typ to „Inny” (`inny`): dostaje go punkt nieznanego typu. */
    types: readonly PointType[];
    rooms: readonly RoomTemplate[];
    /** Nazwy trzech kroków („próba”) i to samo jako robota do zrobienia („do próby”). Klucze kroków są wspólne — są w danych. */
    stepLabel: Readonly<Record<PointStep, string>>;
    stepTodo: Readonly<Record<PointStep, string>>;
    /** Podłączenia punktu: skrót na kratce i pełna nazwa. */
    sideShort: Readonly<Record<PointSide, string>>;
    sideName: Readonly<Record<PointSide, string>>;
    /** Zdanie w pustym panelu „Punkty”. */
    about: string;
  };
  /** Zestawy materiału na start. */
  kits: readonly Kit[];
  /** Kalkulatory w kolejności na ekranie. */
  calculators: readonly CalculatorId[];
  documents: {
    /** Protokół odbioru: pełna nazwa na wydruk i PDF, skrócona do wiadomości i notatki. */
    handoverTitle: Readonly<Record<"paper" | "text", HandoverTitle>>;
  };
  /** Gotowe podpisy zdjęć pod polem podpisu. */
  photoCaptions: readonly string[];
  examples: Readonly<TradeExamples>;
}

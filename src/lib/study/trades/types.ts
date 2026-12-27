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
export type TradeId = "hydraulik" | "elektryk";

export interface PointType {
  id: string;
  label: string;
  sides: PointSide[];
  /** Wysokość podejścia wody [cm] ze standardu G-HEAT (`HEIGHTS` w `content.ts`); `null` = brak w materiale. */
  height: number | null;
  /**
   * Jak z punktu powstaje obwód w rozdzielnicy (`board.ts`): jeden na pomieszczenie, jeden na budowę albo osobny dla
   * każdego punktu. Brak = punkt nie dostaje obwodu sam (internet, domofon, hydraulika).
   */
  circuit?: { per: "room" | "site" | "point"; name: string };
}

export interface RoomTemplate {
  id: string;
  name: string;
  /** Punkty dodawane razem z pomieszczeniem (`PointType.id`). */
  types: string[];
}

/** Kalkulatory, które umie pokazać `CalculatorsSheet.tsx`. */
export type CalculatorId = "slope" | "water-test" | "volume" | "expansion" | "pressure" | "threads" | "voltage-drop" | "cable-size" | "cable-length" | "max-loop" | "home-power" | "board-modules";

/** Tytuł protokołu odbioru: całej budowy i części pomieszczeń. */
interface HandoverTitle {
  whole: string;
  partial: string;
}

/** Nazwa rodzaju materiału w formach, których potrzebują ekrany i dokumenty. */
export interface MaterialWords {
  /** „Kształtki” — nagłówek i pigułka. */
  title: string;
  /** „Kształtka” — jedna pozycja: „Kształtka 2: nazwa”. */
  one: string;
  /** „kształtkę” — „Usuń kształtkę …”. */
  acc: string;
  /** „kształtki” — „Dyktuj kształtki”. */
  accMany: string;
  /** „kształtek” — „Nie rozpoznano kształtek”. */
  gen: string;
  /** „Inna” — pigułka z pustą nazwą do wpisania. */
  other: string;
  /** Rodzaj w kolumnie CSV zużycia: „kształtka”, „rura (m)”. */
  unit: string;
  /** Przykład nazwy z katalogu. */
  example: string;
  /** Przykład dyktowania; `null` — tego rodzaju się nie dyktuje, bo zapisu nie da się pewnie rozpoznać. */
  spoken: string | null;
}

/** Grupa pozycji katalogu do stuknięcia („Puszki”, „YDYp”). */
export interface MaterialGroup { id: string; label: string; items: readonly string[] }

/** Przykłady w polach („np. …”, „Szukaj: …”): sama treść, bez „np.” — resztę zdania dopisuje ekran. */
interface TradeExamples {
  /** „Wpisz, co się dzieje, albo dodaj …” — co jeszcze jest wpisem bez tekstu. */
  entryParts: string;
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
  /** Odhaczenie etapu głosem, z etapem tej branży. */
  spokenStage: string;
}

export interface TradePack {
  id: TradeId;
  /** Nazwa w Ustawieniach i przy budowie. */
  label: string;
  /** Jedno zdanie w Ustawieniach: co daje ta branża. */
  about: string;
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
    /** Krok, który zakrywa robotę: dzieli zdjęcia punktu na „przed” i „po”. */
    coverStep: PointStep;
    /** Podłączenia punktu: skrót na kratce i pełna nazwa. */
    sideShort: Readonly<Partial<Record<PointSide, string>>>;
    sideName: Readonly<Partial<Record<PointSide, string>>>;
    /** Zdanie w pustym panelu „Punkty”. */
    about: string;
    /** Skąd są wysokości startowe — pod listą punktów. */
    heightsNote: string;
    /** Podpis pola „dla jakich punktów” w edycji zestawu. */
    kitsFor: string;
    /** Punkt przed pierwszym krokiem: „bez podejścia”. */
    withoutFirst: string;
    /** Czego nie obejmuje szacunek materiału z punktów. */
    estimateNote: string;
    /** Koniec zdania „Następny etap to zakrycie — …”. */
    photoHint: string;
  };
  /** Materiał: sztuki (`JournalEntry.fittings`) i długości w cm (`JournalEntry.pipes`). Pola wpisu są wspólne, zmieniają się nazwy. */
  material: {
    pieces: MaterialWords;
    lengths: MaterialWords;
    /** Początek zdania „Kształtki liczone od …” w zamówieniu. */
    counted: string;
    /** Co dopisuje zestaw — koniec zdania w oknie zestawów. */
    kitContent: string;
    kitEmpty: string;
    /** Podpowiedź w skanerze kodów auta. */
    packageHint: string;
    vanAbout: string;
    /** Katalog w grupach. Brak — katalog systemów i średnic hydraulika (`catalog.ts`). */
    pieceGroups?: readonly MaterialGroup[];
    lengthGroups?: readonly MaterialGroup[];
  };
  /** Zestawy materiału na start. */
  kits: readonly Kit[];
  /** Kalkulatory w kolejności na ekranie. */
  calculators: readonly CalculatorId[];
  /** Skąd są liczby w kalkulatorach — podpis okna. */
  calculatorsAbout: string;
  /** Protokół branży: próba szczelności we wpisie albo pomiary obwodów w karcie budowy. */
  protocol: "pressure" | "measurements";
  documents: {
    /** Protokół odbioru: pełna nazwa na wydruk i PDF, skrócona do wiadomości i notatki. */
    handoverTitle: Readonly<Record<"paper" | "text", HandoverTitle>>;
    /** Co jest w protokole odbioru — podpis okna. */
    handoverAbout: string;
  };
  /** Zarobek z badania GUS (`GUS_SURVEY` w `myRate.ts`): zł brutto za godzinę z premiami i grupa zawodów, której dotyczy. */
  wages: { hourly: number; group: string };
  /** Gotowe podpisy zdjęć pod polem podpisu. */
  photoCaptions: readonly string[];
  examples: Readonly<TradeExamples>;
}

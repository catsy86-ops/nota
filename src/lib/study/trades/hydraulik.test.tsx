import { readFileSync } from "node:fs";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CalculatorsButton } from "@/components/study/CalculatorsButton";
import { CalculatorsBody } from "@/components/study/CalculatorsSheet";
import { HandoverPaper } from "@/components/study/HandoverPaper";
import { DEFAULT_CHECK_ITEMS } from "../entryCheck";
import { buildHandover, handoverText } from "../handover";
import { DEFAULT_KITS } from "../kits";
import { newPoint, POINT_STEPS, pointsTodo, sidesLabel, sidesName, toggleStep, type PointSide } from "../points";
import { DEFAULT_STAGES } from "../stages";
import { acceptanceChecklist, builtinStageTemplate, stageTemplateKey } from "../stageTemplates";
import { hydraulik } from "./hydraulik";

/**
 * Hydraulik po przenosinach do paczki (B1) ma tę samą treść co przed nimi. Wzorzec `hydraulik.przed-b1.json` zapisano
 * z kodu sprzed zmiany (280df4b5): listy tymi samymi funkcjami, które czyta aplikacja, a przykłady z pól wycięte
 * ze starych plików ekranów. Zmieniasz treść świadomie — popraw wzorzec w tym samym commicie.
 */
const before = JSON.parse(readFileSync("src/lib/study/trades/hydraulik.przed-b1.json", "utf8")) as Record<string, unknown>;

/** Nazwy etapów własnych, po jednej na każde słowo dopasowania, i jedna, której nic nie łapie. */
const OWN_STAGES = [
  "Próbne uruchomienie", "Szczelność gazu", "Zakrycie bruzd", "Biały montaż parter", "Odbiór kotłowni", "Pion kuchnia",
  "Podejścia góra", "Rury podposadzkowe", "Wodociąg", "Kocioł i grzejniki",
];
const SIDES: PointSide[] = ["z", "c", "k"];

/** Treść hydraulika widziana przez publiczne funkcje Pracy. */
function content() {
  const card = { id: "s1", name: "Lipowa 5", address: "", investor: "" };
  const whole = buildHandover([], card, 0);
  const partial = { ...whole, scope: ["Łazienka"] };
  const point = newPoint("p1", "r1", "umywalka", 0);
  const paperTitle = (h: typeof whole) => {
    const { container } = render(<HandoverPaper handover={h} />);
    const title = container.querySelector("h2")!.textContent;
    cleanup();
    return title;
  };
  const calculators = render(<CalculatorsBody trades={["hydraulik"]} />).container;
  const button = render(<CalculatorsButton />).container.querySelector("button")!;
  return JSON.parse(JSON.stringify({
    stages: DEFAULT_STAGES,
    stageTemplates: DEFAULT_STAGES.map((s) => [s.id, builtinStageTemplate(s.id)]),
    ownStageKeys: OWN_STAGES.map((name) => [name, stageTemplateKey({ id: "s-1", name })]),
    acceptance: acceptanceChecklist(DEFAULT_STAGES, []),
    entryCheck: DEFAULT_CHECK_ITEMS,
    pointTypes: hydraulik.points.types,
    rooms: hydraulik.points.rooms,
    steps: POINT_STEPS.map((s) => [s, hydraulik.points.stepLabel[s]]),
    stepsTodo: [0, 1, 2].map((n) => pointsTodo([n === 0 ? point : toggleStep(point, n - 1, 1)])),
    sides: SIDES.map((s) => [s, sidesLabel([s]), sidesName([s])]),
    kits: DEFAULT_KITS,
    calculators: [...calculators.querySelectorAll("section")].map((s) => s.getAttribute("aria-label")),
    handover: { paper: [whole, partial].map(paperTitle), text: [whole, partial].map((h) => handoverText(h).split("\n")[0]) },
    examples: hydraulik.examples,
    photoCaptions: hydraulik.photoCaptions,
    pointsAbout: hydraulik.points.about,
    calculatorsTitle: button.title,
  })) as Record<string, unknown>;
}

afterEach(cleanup);

describe("paczka hydraulika — treść jak przed przenosinami", () => {
  const now = content();
  it.each(Object.keys(before))("%s", (key) => {
    expect(now[key]).toEqual(before[key]);
  });

  it("wzorzec obejmuje wszystko, co porównujemy", () => {
    expect(Object.keys(before).sort()).toEqual(Object.keys(now).sort());
  });
});

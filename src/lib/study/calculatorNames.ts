import type { CalculatorId } from "./trades/types";

/** Krótkie nazwy: podpowiedź przycisku i skróty w oknie. Osobny plik, bo `CalculatorsSheet` dociąga się dopiero po otwarciu. */
export const CALCULATOR_NAME: Record<CalculatorId, string> = {
  slope: "spadek", "water-test": "próba wodna", volume: "pojemność", expansion: "wydłużenie", pressure: "ciśnienie", threads: "gwinty",
  "voltage-drop": "spadek napięcia", "cable-size": "przekrój i zabezpieczenie", "cable-length": "długość kabla",
  "max-loop": "pętla zwarcia", "home-power": "moc mieszkania", "board-modules": "wielkość rozdzielnicy",
};

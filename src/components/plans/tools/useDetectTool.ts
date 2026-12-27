import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { AnalysisProject, DetectedText, PipeRoute, PlanColor, PlanPoint, SystemType } from "@/lib/plans/model";
import { systemsFor } from "@/lib/plans/systems";
import { newPlanId, savePlanEntity, setPlanColors, stopPlansCapture } from "@/lib/plans/plansStore";
import type { DetectRun, RouteProposal } from "../DetectPanel";
import { usePlanTrades } from "../planTrades";

/**
 * Propozycje tras z koloru (faza 5): pipeta, kolor, tolerancja, instalacja i wyniki — tylko w edytorze.
 * Do analizy trafiają po „Dodaj” jako trasy do weryfikacji, a kolor zapamiętuje się jako warstwa instalacji (`k␁`).
 */
export function useDetectTool(project: AnalysisProject, texts: readonly DetectedText[], colors: readonly PlanColor[]) {
  const pid = project.id;
  const [picking, setPicking] = useState(false);
  const [color, setColor] = useState<string | null>(null);
  const [tolerance, setTolerance] = useState(0.25);
  const trades = usePlanTrades();
  const [chosen, setSystem] = useState<SystemType | null>(null);
  const system = chosen ?? systemsFor(trades)[0];
  const [run, setRun] = useState<DetectRun>({ state: "idle" });
  const [proposals, setProposals] = useState<RouteProposal[]>([]);
  /** Numer przebiegu wyszukiwania — wynik anulowanego (albo starszego) przebiegu jest pomijany. */
  const runRef = useRef(0);

  // Wyjście z edytora przerywa trwające wyszukiwanie (jak OCR) i zwalnia obraz z pamięci.
  useEffect(() => () => {
    runRef.current++;
    void import("@/workers/planDetect").then((m) => m.cancelDetect()).catch(() => {});
    void import("@/lib/plans/detect/detectClient").then((m) => m.releaseDetectCache()).catch(() => {});
  }, []);

  /** Stuknięcie pipetą: kolor linii pod palcem; znany kolor od razu podpowiada instalację. */
  const pickAt = (p: PlanPoint) => {
    setPicking(false);
    void import("@/lib/plans/detect/detectClient").then((m) => m.sampleColor(project, p.x, p.y)).then((hex) => {
      if (!hex) { toast.error("W tym miejscu jest tło — stuknij dokładnie w linię"); return; }
      setColor(hex);
      const known = colors.find((c) => c.hex === hex);
      if (known) setSystem(known.system);
    }).catch(() => toast.error("Nie udało się odczytać koloru"));
  };

  async function start() {
    if (!color) return;
    const id = ++runRef.current;
    setRun({ state: "running" });
    try {
      const { detectRoutes } = await import("@/lib/plans/detect/detectClient");
      const found = await detectRoutes(project, texts, color, tolerance);
      if (runRef.current !== id) return;
      setProposals(found.map((l) => ({ id: newPlanId("route"), pts: l.pts, confidence: l.confidence })));
      setRun({ state: "idle" });
      if (!found.length) toast("Nie znaleziono linii w tym kolorze — zwiększ tolerancję albo wskaż kolor jeszcze raz");
    } catch (e) {
      if (runRef.current !== id) return;
      setRun({ state: "error", message: (e as Error).message || "Wyszukiwanie tras się nie udało." });
    }
  }

  const cancel = () => {
    runRef.current++;
    void import("@/workers/planDetect").then((m) => m.cancelDetect());
    setRun({ state: "idle" });
  };

  /** Dodaje propozycje jako trasy „do weryfikacji” i zapamiętuje kolor warstwy → instalacja. */
  const add = (list: readonly RouteProposal[]) => {
    stopPlansCapture();
    let added = 0;
    for (const p of list) {
      const route: PipeRoute = { id: p.id, system, pts: p.pts, source: "auto", confidence: p.confidence, verified: false, at: Date.now() + added };
      if (savePlanEntity("r", pid, route)) added++;
    }
    if (color) setPlanColors(pid, [{ hex: color, system }, ...colors.filter((c) => c.hex !== color)]);
    setProposals((cur) => cur.filter((x) => !list.includes(x)));
    if (added < list.length) toast.error("Część tras nie zmieściła się (limit 500 w analizie)");
  };

  const reject = (id: string) => setProposals((l) => l.filter((p) => p.id !== id));

  return { picking, setPicking, color, tolerance, setTolerance, system, setSystem, run, proposals, pickAt, start, cancel, add, reject };
}

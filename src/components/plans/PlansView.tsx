import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { usePlan, usePlans } from "@/lib/plans/plansStore";
import { yjsStore } from "@/lib/yjsStore";
import { NewAnalysisDialog } from "./NewAnalysisDialog";
import { PlanEditor } from "./PlanEditor";
import { PlansList } from "./PlansList";
import { PlanTradesProvider, useTradesOf } from "./planTrades";
import { PLAN_PARAM } from "@/lib/plans/planParam";
import { onPlanHandoff, takePlanHandoff, type PlanHandoff } from "@/lib/plans/planHandoff";
import type { PlanData } from "@/lib/plans/yPlans";

/**
 * Zakładka „Plany” w Pracy (do 2026-11-05 osobny dział) — Analizator planów hydraulicznych
 * (`docs-zrobione/plan-analizator-planow-2026-11-01.md`): lista analiz albo edytor jednej. Ładowany leniwie, poza precache (D2). Otwarta analiza wynika z adresu
 * routera, więc systemowe „wstecz” i odświeżenie działają bez własnego stanu.
 */
export default function PlansView() {
  const plans = usePlans();
  const location = useLocation();
  const navigate = useNavigate();
  const openId = new URLSearchParams(location.search).get(PLAN_PARAM);
  const [creating, setCreating] = useState(false);
  const plan = usePlan(openId);
  // „Do Planów” ze skrzynki albo karty budowy: odłożony plik otwiera „Nową analizę” (także gdy widok już stoi).
  const [handoff, setHandoff] = useState<PlanHandoff | null>(null);
  /** „Nowa wersja planu” (P7): analiza, której kolejną wersję tworzy okno importu. */
  const [versionOf, setVersionOf] = useState<PlanData | null>(null);
  useEffect(() => {
    const check = () => { const h = takePlanHandoff(); if (h) { setHandoff(h); setCreating(true); } };
    check();
    return onPlanHandoff(check);
  }, []);

  const open = useCallback((pid: string) => {
    const params = new URLSearchParams(window.location.search);
    params.set(PLAN_PARAM, pid);
    navigate({ pathname: window.location.pathname, search: `?${params.toString()}` }, { state: { fromList: true } });
  }, [navigate]);

  const close = useCallback(() => {
    // Wejście z listy cofamy historią (jak systemowe „wstecz”); z linku tylko zdejmujemy parametr.
    if ((location.state as { fromList?: boolean } | null)?.fromList) { navigate(-1); return; }
    const params = new URLSearchParams(window.location.search);
    params.delete(PLAN_PARAM);
    const rest = params.toString();
    navigate({ pathname: window.location.pathname, search: rest ? `?${rest}` : "" }, { replace: true });
  }, [navigate, location.state]);

  // Dokument wczytuje się z dysku po starcie — do tego czasu „brak analizy” nie znaczy, że jej nie ma.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { let on = true; void yjsStore.ready().finally(() => { if (on) setLoaded(true); }); return () => { on = false; }; }, []);

  // Analiza usunięta (np. na drugim urządzeniu) albo zły link — wracamy do listy.
  const missing = loaded && openId !== null && plan === null;
  useEffect(() => { if (missing) navigate({ pathname: window.location.pathname, search: "" }, { replace: true }); }, [missing, navigate]);

  const trades = useTradesOf(plan?.project);

  return (
    <div className="w-full" data-testid="plans-view">
      {/* `key`: narzędzia (szkice, propozycje OCR i tras) należą do jednej analizy — inna analiza to świeży edytor. */}
      {plan ? <PlanTradesProvider value={trades}><PlanEditor key={plan.project.id} plan={plan} onBack={close} onOpenPlan={open} onNewVersion={() => { setVersionOf(plan); setCreating(true); }} /></PlanTradesProvider> : <PlansList plans={plans} loaded={loaded} onOpen={open} onNew={() => setCreating(true)} />}
      <NewAnalysisDialog open={creating} onOpenChange={(o) => { setCreating(o); if (!o) { setHandoff(null); setVersionOf(null); } }} onCreated={open} handoff={handoff} versionOf={versionOf}
        nextRev={versionOf ? Math.max(0, ...plans.filter((d) => (d.project.series ?? d.project.id) === (versionOf.project.series ?? versionOf.project.id)).map((d) => d.project.rev ?? 1)) + 1 : undefined} />
    </div>
  );
}

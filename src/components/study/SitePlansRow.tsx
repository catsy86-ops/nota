import { Ruler } from "lucide-react";
import { Button } from "@/components/ui/button";
import { plansForSite } from "@/lib/plans/pinIndex";
import { PLAN_PARAM } from "@/lib/plans/planParam";

/**
 * „Analizy planów” w karcie budowy (plan końcowy P8): analizy przypisane do tej budowy z otwieraniem w Planach.
 * Przejście przez historię przeglądarki (`pushState` + `popstate`), jak „Pokaż na planie” — karta bywa poza routerem.
 */
export function SitePlansRow({ siteId, onOpen }: { siteId: string; onOpen?: () => void }) {
  const plans = plansForSite(siteId);
  if (plans.length === 0) return null;
  const open = (pid: string) => {
    onOpen?.();
    window.history.pushState(null, "", `/praca?${PLAN_PARAM}=${encodeURIComponent(pid)}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  };
  return (
    <section aria-label="Analizy planów" data-testid="site-plans" className="space-y-1">
      <h3 className="flex items-center gap-2 section-caps"><Ruler className="size-3.5" aria-hidden />Analizy planów</h3>
      <ul className="space-y-0.5">
        {plans.slice(0, 10).map((p) => (
          <li key={p.pid}>
            <Button type="button" variant="ghost" size="sm" onClick={() => open(p.pid)} className="h-auto min-h-9 w-full justify-start px-2 text-left font-normal coarse:min-h-11">
              {p.rev ? `v${p.rev} · ` : ""}{p.name}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

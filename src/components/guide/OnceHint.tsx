import type { ReactNode } from "react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Lightbulb, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { claimHintSlot, getHintSlot, markGuideSeen, releaseHintSlot, shouldAutoShow, subscribeHintSlot, type GuideId } from "@/lib/guides";

/**
 * Jednorazowa podpowiedź w dziale (Grafik, P0.6 Pracy): pokazana przy pierwszym spotkaniu, po zamknięciu nie wraca
 * (`kaczy.guides.seen`). `action` — opcjonalny przycisk, który też zamyka podpowiedź.
 * Najwyżej jedna naraz: podpowiedź, która trafi na zajęte miejsce, czeka do kolejnego wejścia na ekran
 * (miejsce zwalnia zamknięcie albo zejście z ekranu tej, która je zajmuje).
 */
export function OnceHint({ id, label, title, children, action, testId, className }: {
  id: GuideId;
  /** Nazwa obszaru dla czytnika ekranu („Podpowiedź: …”). */
  label: string;
  title: string;
  children: ReactNode;
  action?: { label: string; onClick: () => void };
  testId?: string;
  className?: string;
}) {
  const [done, setDone] = useState(() => !shouldAutoShow(id));
  const slot = useSyncExternalStore(subscribeHintSlot, getHintSlot, getHintSlot);
  // Podpowiedź, która przy wejściu zastała zajęte miejsce, czeka do kolejnego wejścia — nie wskakuje po zamknięciu innej.
  useEffect(() => {
    if (done) return;
    claimHintSlot(id);
    return () => releaseHintSlot(id);
  }, [id, done]);
  if (done || slot !== id) return null;
  // Miejsce wolne od razu: akcja podpowiedzi często przenosi na inny ekran w tej samej klatce, a ten ma już swoją kolej.
  const close = () => { releaseHintSlot(id); markGuideSeen(id); setDone(true); };
  return (
    <HintCard label={`Podpowiedź: ${label}`} icon={Lightbulb} title={title} action={action && { label: action.label, onClick: () => { close(); action.onClick(); } }} onClose={close} closeLabel="Zamknij podpowiedź" testId={testId} className={className}>
      {children}
    </HintCard>
  );
}

/**
 * Karta podpowiedzi i przypomnienia w treści działu: ikona, pogrubiony tytuł z treścią, opcjonalny przycisk i „×”.
 * Wspólny wygląd jednorazowych podpowiedzi (`OnceHint`) i przypomnienia o raporcie w Pracy (`ReportNudgeCard`).
 */
export function HintCard({ label, icon: Icon, title, children, action, onClose, closeLabel, testId, className }: {
  /** Nazwa dostępna obszaru (`aside`). */
  label: string;
  icon: LucideIcon;
  title: string;
  children: ReactNode;
  /** `primary` — wypełniony przycisk (główna akcja przypomnienia), inaczej obrys. */
  action?: { label: string; onClick: () => void; primary?: boolean };
  onClose: () => void;
  closeLabel: string;
  testId?: string;
  className?: string;
}) {
  return (
    <aside aria-label={label} data-testid={testId} className={cn(cardVariant("status", "info"), "flex items-start gap-3 bg-primary/10 p-3 text-sm", className)}>
      <Icon className="mt-0.5 size-4 shrink-0 text-primary-ink" aria-hidden />
      <div className="min-w-0 flex-1 space-y-2">
        <p className="leading-relaxed"><span className="font-semibold">{title}</span> {children}</p>
        {action && <Button type="button" size="sm" variant={action.primary ? "default" : "outline"} className="coarse:min-h-11" onClick={action.onClick}>{action.label}</Button>}
      </div>
      <Button type="button" onClick={onClose} aria-label={closeLabel} variant="ghost" size="icon-sm" className="-m-1 rounded-full text-muted-foreground">
        <X className="size-4" aria-hidden />
      </Button>
    </aside>
  );
}

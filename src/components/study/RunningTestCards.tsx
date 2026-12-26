import { useEffect, useState } from "react";
import { Gauge } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { toastWithUndo } from "@/lib/undoToast";
import { openJournalEdit } from "@/lib/study/entrySheet";
import { parkTest, updateParkedTest, useParkedTests, type ParkedTest } from "@/lib/study/parkedTests";
import { clockLabel, remainingSec, testVerdict, type PressureTest } from "@/lib/study/pressureTest";
import { useSiteDirectory } from "@/lib/study/store";
import { PressureTestTimer } from "./PressureTestTimer";

/** Krok 1.7: trwające próby szczelności nad zakładkami Pracy — minutnik jest pod ręką, a wpisy zapisuje się w tym czasie normalnie. */
export function RunningTestCards() {
  const parked = useParkedTests();
  return <>{parked.map((p) => <RunningTestCard key={p.test.startedAt} parked={p} />)}</>;
}

function RunningTestCard({ parked }: { parked: ParkedTest }) {
  const { test } = parked;
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const site = useSiteDirectory().find((s) => s.id === parked.siteId)?.name ?? parked.site;
  const left = remainingSec(test, now);

  function update(next: PressureTest) {
    const out = updateParkedTest(parked, next);
    if (out.kind === "cancelled") toastWithUndo("Przerwano próbę szczelności", () => parkTest(parked));
    else if (out.kind === "failed") toast.error("Nie udało się zapisać wyniku próby", { description: "Próba została. Spróbuj jeszcze raz." });
    else if (out.kind === "saved") {
      const verdict = testVerdict(next);
      toast.success(`Zapisano wynik próby${verdict ? `: ${verdict}` : ""}`, { action: { label: "Otwórz wpis", onClick: () => openJournalEdit(out.entry) } });
    }
  }

  return (
    <aside aria-label={`Próba szczelności${site ? `: ${site}` : ""}`} data-testid="running-test" className={cn(cardVariant("status", "info"), "flex flex-wrap items-center gap-x-3 gap-y-2 bg-primary/10 p-3 text-sm")}>
      <Gauge className="size-4 shrink-0 text-primary-ink" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Próba szczelności</p>
        {site && <p className="truncate">{site}</p>}
        <p className="text-muted-foreground">
          {left > 0 ? <>Do końca <span className="font-mono tabular-nums" data-testid="running-test-clock">{clockLabel(left)}</span></> : "Czas minął, wpisz ciśnienie końcowe"}
        </p>
      </div>
      <Button type="button" size="sm" variant={left > 0 ? "outline" : "default"} onClick={() => setOpen(true)} className="shrink-0 coarse:min-h-11">{left > 0 ? "Minutnik" : "Wpisz wynik"}</Button>
      <PressureTestTimer open={open} onOpenChange={setOpen} test={test} onUpdate={update} />
    </aside>
  );
}

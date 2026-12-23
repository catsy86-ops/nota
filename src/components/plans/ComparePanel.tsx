import { CopyPlus, GitCompare } from "lucide-react";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { Slider } from "@/components/ui/slider";
import type { PlanData } from "@/lib/plans/yPlans";
import type { CompareMode } from "./CompareLayer";
import { planHeading, planSection } from "./planUi";

const MODES: { value: CompareMode; label: string }[] = [
  { value: "curtain", label: "Kurtyna" },
  { value: "overlay", label: "Nakładka" },
  { value: "diff", label: "Różnica" },
];
const ALIGN_HINT = [
  "Stuknij charakterystyczny punkt na bieżącej wersji (np. narożnik ściany).",
  "Stuknij ten sam punkt na drugiej wersji (półprzezroczystej).",
  "Stuknij drugi punkt na bieżącej wersji — daleko od pierwszego.",
  "Stuknij ten sam drugi punkt na drugiej wersji.",
];

/** Etykieta wersji: „v2 · Parter” albo sama nazwa poza serią. */
const versionLabel = (d: PlanData) => (d.project.rev ? `v${d.project.rev} · ${d.project.name}` : d.project.name);

/**
 * „Wersje i porównanie” (plan końcowy P7): wersje tego arkusza z otwieraniem, „Nowa wersja planu”, „Porównaj z…”
 * w trzech trybach, ręczne wyrównanie w dwóch punktach i wynik różnicy.
 */
export function CompareSection({ plan, plans, onOpen, onNewVersion, otherId, onOther, mode, onMode, pos, onPos, aligning, onAlign, onResetAlign, diffInfo }: {
  plan: PlanData;
  plans: readonly PlanData[];
  onOpen: (pid: string) => void;
  onNewVersion: () => void;
  otherId: string | null;
  onOther: (pid: string | null) => void;
  mode: CompareMode;
  onMode: (m: CompareMode) => void;
  pos: number;
  onPos: (v: number) => void;
  /** Krok ręcznego wyrównania (0–3) albo `null`. */
  aligning: number | null;
  onAlign: (on: boolean) => void;
  onResetAlign: () => void;
  diffInfo: string | null;
}) {
  const series = plan.project.series ?? plan.project.id;
  const versions = plans.filter((d) => (d.project.series ?? d.project.id) === series && d.project.rev).sort((a, b) => (a.project.rev ?? 0) - (b.project.rev ?? 0));
  const others = [...plans.filter((d) => d.project.id !== plan.project.id)].sort((a, b) => {
    const sa = (a.project.series ?? a.project.id) === series ? 0 : 1, sb = (b.project.series ?? b.project.id) === series ? 0 : 1;
    return sa - sb || b.lastEdit - a.lastEdit;
  });
  return (
    <section className={planSection} aria-label="Wersje i porównanie" data-testid="plan-versions">
      <h3 className={planHeading}>Wersje i porównanie</h3>
      {versions.length > 1 && (
        <ul className="space-y-0.5" data-testid="plan-version-list">
          {versions.map((d) => (
            <li key={d.project.id}>
              <Button type="button" variant="ghost" onClick={() => onOpen(d.project.id)} disabled={d.project.id === plan.project.id} aria-current={d.project.id === plan.project.id || undefined}
                className="h-auto min-h-10 w-full justify-start px-2 text-left text-sm font-normal coarse:min-h-11">
                {versionLabel(d)}{d.project.id === plan.project.id ? " (otwarta)" : ""}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button type="button" variant="outline" onClick={onNewVersion} className="pressable w-full gap-1.5 coarse:h-11"><CopyPlus className="size-4" aria-hidden />Nowa wersja planu</Button>
      {others.length > 0 && (
        <Field label="Porównaj z…">
          {(p) => (
            <Select {...p} value={otherId ?? ""} onChange={(e) => onOther(e.target.value || null)} className="w-full">
              <option value="">Bez porównania</option>
              {others.map((d) => <option key={d.project.id} value={d.project.id}>{versionLabel(d)}</option>)}
            </Select>
          )}
        </Field>
      )}
      {otherId && (
        <div className="space-y-2" data-testid="plan-compare-tools">
          <Segmented label="Tryb porównania" options={MODES} value={mode} onChange={onMode} />
          {mode === "curtain" && (
            <Slider value={[pos * 100]} min={0} max={100} step={1} onValueChange={(v) => onPos((v[0] ?? 50) / 100)} aria-label="Położenie kurtyny" className="coarse:py-2" />
          )}
          {diffInfo && <p className="text-sm" aria-live="polite" data-testid="plan-compare-diff"><GitCompare className="mr-1 inline size-4 align-text-bottom" aria-hidden />{diffInfo}</p>}
          {aligning !== null ? (
            <div className="space-y-2">
              <p className="text-sm" aria-live="polite">{ALIGN_HINT[aligning]}</p>
              <Button type="button" variant="ghost" onClick={() => onAlign(false)} className="pressable w-full coarse:h-11">Anuluj wyrównanie</Button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="outline" onClick={() => onAlign(true)} className="pressable coarse:h-11">Wyrównaj ręcznie</Button>
              <Button type="button" variant="ghost" onClick={onResetAlign} disabled={plan.align?.to !== otherId} className="pressable coarse:h-11">Wyrównanie domyślne</Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

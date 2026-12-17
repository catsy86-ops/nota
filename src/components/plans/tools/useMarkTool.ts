import { useState } from "react";
import { toast } from "sonner";
import { PLAN_MARK_TEXT_MAX, type MarkColor, type MarkType, type PlanMark, type PlanPoint } from "@/lib/plans/model";
import { newPlanId, savePlanEntity, stopPlansCapture } from "@/lib/plans/plansStore";
import { defaultMarkColor, MARK_POINTS } from "@/lib/plans/marks";

export type MarkKind = Exclude<MarkType, "measure">;

/**
 * Narzędzie „Oznacz” (plan końcowy P5): pinezka (jedno stuknięcie), chmurka i strzałka (dwa stuknięcia), tekst
 * (stuknięcie, potem treść w panelu). Zapisany znacznik zostaje zaznaczony (`onSaved`) — panel pokazuje jego akcje.
 */
export function useMarkTool(pid: string, onSaved: (id: string) => void) {
  const [kind, setKindState] = useState<MarkKind>("pin");
  const [color, setColor] = useState<MarkColor>(defaultMarkColor("pin"));
  const [pending, setPending] = useState<number[]>([]);
  const [text, setText] = useState("");

  const save = (pts: number[], body?: string) => {
    const mark: PlanMark = { id: newPlanId("mark"), type: kind, pts, color, ...(body ? { text: body } : {}), at: Date.now() };
    stopPlansCapture();
    if (!savePlanEntity("a", pid, mark)) { toast.error("Nie udało się zapisać znacznika (limit 500 znaczników w analizie)"); return; }
    setPending([]);
    setText("");
    onSaved(mark.id);
  };

  const tap = (p: PlanPoint) => {
    const next = [...pending, Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10];
    if (kind === "text") { setPending(next.slice(-2)); return; }
    if (next.length / 2 >= MARK_POINTS[kind]) save(next);
    else setPending(next);
  };

  const saveText = () => {
    const body = text.trim().slice(0, PLAN_MARK_TEXT_MAX);
    if (kind !== "text" || pending.length < 2 || !body) return;
    save(pending.slice(0, 2), body);
  };

  const setKind = (k: MarkKind) => { setKindState(k); setColor(defaultMarkColor(k)); setPending([]); };
  const reset = () => { setPending([]); setText(""); };

  return { kind, setKind, color, setColor, pending, text, setText, tap, saveText, reset };
}

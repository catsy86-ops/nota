import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { builtinStageTemplate, STAGE_TEMPLATE_ITEMS_MAX, type StageTemplate } from "@/lib/study/stageTemplates";
import { setStageTemplate } from "@/lib/study/stageTemplateStore";
import { useTradePack } from "../tradeContext";

const areaCls = "w-full rounded-field border border-input bg-background px-3 py-2 text-base text-foreground outline-hidden focus:ring-2 focus:ring-ring sm:text-sm";
const toLines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, STAGE_TEMPLATE_ITEMS_MAX);

/**
 * Edycja szablonu wpisu dla etapu (B2.9 planu końcowego): lista kontrolna i podpowiedzi zdjęć, po jednej pozycji
 * w linii. Zapis na tym urządzeniu; „Przywróć domyślne” wraca do wbudowanego (gdy etap ma taki).
 */
export function StageTemplateEditor({ templateKey, current, stageName, onDone }: {
  templateKey: string;
  current: StageTemplate | null;
  stageName: string;
  onDone: () => void;
}) {
  const pack = useTradePack();
  const [check, setCheck] = useState((current?.checklist ?? []).join("\n"));
  const [photos, setPhotos] = useState((current?.photos ?? []).join("\n"));
  const builtin = builtinStageTemplate(templateKey);
  const save = () => {
    const checklist = toLines(check), ph = toLines(photos);
    setStageTemplate(templateKey, checklist.length || ph.length ? { checklist, photos: ph } : null);
    onDone();
  };
  return (
    <div className="space-y-2" data-testid="stage-template-editor">
      <p className="ui-hint">Szablon dla etapu „{stageName}” na tym urządzeniu. Jedna pozycja w linii.</p>
      <Field label="Lista kontrolna">{(p) => <textarea {...p} value={check} onChange={(e) => setCheck(e.target.value)} rows={4} className={areaCls} placeholder={`np. ${pack.examples.stageCheck}`} />}</Field>
      <Field label="Co sfotografować">{(p) => <textarea {...p} value={photos} onChange={(e) => setPhotos(e.target.value)} rows={2} className={areaCls} placeholder={`np. ${pack.examples.stagePhoto}`} />}</Field>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={save} className="pressable coarse:h-11">Zapisz szablon</Button>
        {builtin && <Button type="button" size="sm" variant="outline" onClick={() => { setStageTemplate(templateKey, null); onDone(); }} className="pressable coarse:h-11">Przywróć domyślne</Button>}
        <Button type="button" size="sm" variant="ghost" onClick={onDone} className="pressable coarse:h-11">Anuluj</Button>
      </div>
    </div>
  );
}

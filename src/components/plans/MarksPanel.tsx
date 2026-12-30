import { dateLocal } from "@/lib/dateFormat";
import { useMemo, useState } from "react";
import { Check, ExternalLink, Link2, Link2Off, MapPin, Trash, TriangleAlert } from "lucide-react";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { MARK_COLORS, PLAN_MARK_TEXT_MAX, type MarkColor, type PlanMark } from "@/lib/plans/model";
import { MARK_COLOR_LABEL, MARK_COLOR_VAR } from "@/lib/plans/marks";
import type { JournalEntry } from "@/lib/study/journalEntry";
import { reopenProblem, setProblemResolved } from "@/lib/study/store";
import { FaultFields } from "@/components/study/FaultFields";
import { cn } from "@/lib/utils";
import type { MarkKind } from "./tools/useMarkTool";
import { planHeading, planSection } from "./planUi";

const KINDS: { value: MarkKind; label: string }[] = [
  { value: "pin", label: "Pinezka" },
  { value: "cloud", label: "Chmurka" },
  { value: "arrow", label: "Strzałka" },
  { value: "text", label: "Tekst" },
];
const KIND_HINT: Record<MarkKind, [string, string]> = {
  pin: ["Stuknij miejsce pinezki — potem możesz dodać usterkę do Dziennika.", ""],
  cloud: ["Stuknij pierwszy narożnik chmurki.", "Stuknij przeciwległy narożnik."],
  arrow: ["Stuknij początek strzałki.", "Stuknij miejsce, które ma wskazać grot."],
  text: ["Stuknij miejsce tekstu.", "Wpisz tekst i dodaj go."],
};
const MARK_LABEL: Record<PlanMark["type"], string> = { pin: "Pinezka", cloud: "Chmurka", arrow: "Strzałka", text: "Tekst", measure: "Pomiar" };

/** Wybór koloru z tokenów motywu — kółka z nazwą dla czytnika ekranu. */
function ColorPicker({ value, onChange }: { value: MarkColor; onChange: (c: MarkColor) => void }) {
  return (
    <ToggleGroup variant="plain" aria-label="Kolor znacznika" value={value} onValueChange={(v) => onChange(v as MarkColor)} className="flex gap-2">
      {MARK_COLORS.map((c) => (
        <ToggleGroupItem key={c} value={c} aria-label={MARK_COLOR_LABEL[c]}
          className={cn(buttonVariants({ variant: "ghost" }), "size-9 rounded-full p-0 coarse:size-11", c === value && "ring-2 ring-ring ring-offset-2 ring-offset-card")}>
          <span aria-hidden className="size-6 rounded-full border border-border/60" style={{ background: `var(${MARK_COLOR_VAR[c]})` }} />
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Narzędzie „Oznacz”: rodzaj, kolor, podpowiedź kolejnego stuknięcia i treść tekstu. */
export function MarkSection({ kind, onKind, color, onColor, pendingPoints, text, onText, onSaveText, onCancel }: {
  kind: MarkKind;
  onKind: (k: MarkKind) => void;
  color: MarkColor;
  onColor: (c: MarkColor) => void;
  pendingPoints: number;
  text: string;
  onText: (t: string) => void;
  onSaveText: () => void;
  onCancel: () => void;
}) {
  return (
    <section className={planSection} aria-label="Oznacz" data-testid="plan-mark-tool">
      <h3 className={planHeading}>Oznacz</h3>
      <Segmented label="Rodzaj znacznika" options={KINDS} value={kind} onChange={onKind} />
      <ColorPicker value={color} onChange={onColor} />
      <p className="text-sm text-muted-foreground" aria-live="polite">{KIND_HINT[kind][pendingPoints > 0 ? 1 : 0] || KIND_HINT[kind][0]}</p>
      {kind === "text" && pendingPoints > 0 && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); onSaveText(); }}>
          <Field label="Tekst">{(p) => <Input {...p} value={text} onChange={(e) => onText(e.target.value.slice(0, PLAN_MARK_TEXT_MAX))} autoFocus placeholder="np. zmiana trasy pionu" className="coarse:h-11" />}</Field>
          <Button type="submit" disabled={!text.trim()} className="pressable w-full coarse:h-11">Dodaj tekst</Button>
        </form>
      )}
      {pendingPoints > 0 && <Button type="button" variant="ghost" onClick={onCancel} className="pressable w-full coarse:h-11">Anuluj</Button>}
    </section>
  );
}

/**
 * Zaznaczony znacznik: opis, kolor, usunięcie, a dla pinezki — usterka w Dzienniku („Dodaj usterkę”), połączenie
 * z istniejącym wpisem albo otwarcie połączonego wpisu.
 */
export function MarkEditSection({ mark, entries, linked, onChange, onDelete, onDefect, onOpenEntry, busy }: {
  mark: PlanMark;
  /** Wpisy do „Połącz z wpisem” (ostatnie, z budowy analizy, jeśli ma budowę). */
  entries: readonly JournalEntry[];
  /** Wpis połączony z pinezką (jeśli jest w Dzienniku). */
  linked: JournalEntry | null;
  onChange: (m: PlanMark) => void;
  onDelete: () => void;
  onDefect: () => void;
  onOpenEntry: (e: JournalEntry) => void;
  busy: boolean;
}) {
  const [text, setText] = useState(mark.text ?? "");
  const [shown, setShown] = useState(mark.id + (mark.text ?? ""));
  // Inny znacznik albo zmiana z zewnątrz odświeża pole — w renderze, nie w efekcie.
  if (shown !== mark.id + (mark.text ?? "")) { setShown(mark.id + (mark.text ?? "")); setText(mark.text ?? ""); }
  const [linking, setLinking] = useState(false);
  const options = useMemo(() => entries.slice(0, 50), [entries]);
  const commitText = () => {
    const t = text.trim().slice(0, PLAN_MARK_TEXT_MAX);
    if (t !== (mark.text ?? "")) onChange({ ...mark, ...(t ? { text: t } : { text: undefined }) });
  };

  return (
    <section className={planSection} aria-label={`Zaznaczony znacznik: ${MARK_LABEL[mark.type]}`} data-testid="plan-mark-edit">
      <h3 className={cn(planHeading, "flex items-center gap-2")}><MapPin className="size-4 text-primary-ink" aria-hidden />{MARK_LABEL[mark.type]}</h3>
      {mark.type !== "measure" && (
        <>
          <Field label={mark.type === "text" ? "Tekst" : "Opis"}>
            {(p) => <Input {...p} value={text} onChange={(e) => setText(e.target.value)} onBlur={commitText} onKeyDown={(e) => { if (e.key === "Enter") commitText(); }} placeholder="np. przeciek przy pionie" className="coarse:h-11" />}
          </Field>
          {linked?.kind === "problem" ? <p className="ui-meta">Kolor pinezki pokazuje stan usterki.</p> : <ColorPicker value={mark.color ?? "primary"} onChange={(c) => onChange({ ...mark, color: c })} />}
        </>
      )}
      {mark.type === "pin" && (
        <div className="space-y-2" data-testid="plan-pin-journal">
          {linked ? (
            <>
            <div className="flex items-center gap-2 rounded-field border border-border/60 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{linked.kind === "problem" ? "Usterka" : "Wpis"}: {linked.text || "bez opisu"}</span>
              <Button type="button" variant="ghost" size="sm" onClick={() => onOpenEntry(linked)} className="pressable shrink-0 gap-1 coarse:h-11"><ExternalLink className="size-4" aria-hidden />Otwórz wpis</Button>
              <Button type="button" variant="ghost" size="icon" onClick={() => onChange({ ...mark, entryId: undefined })} className="size-9 shrink-0 coarse:size-11" aria-label="Odłącz wpis"><Link2Off className="size-4" aria-hidden /></Button>
            </div>
            {linked.kind === "problem" && (
              <div className="space-y-2" data-testid="plan-pin-fault">
                {linked.resolved === undefined ? (
                  <>
                    <FaultFields key={linked.id} fault={linked} />
                    <Button type="button" onClick={() => setProblemResolved(linked.id, true)} className="pressable w-full gap-1.5 coarse:h-11"><Check className="size-4" aria-hidden />Naprawione</Button>
                  </>
                ) : (
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span>Naprawiona {dateLocal(new Date(linked.resolved))}</span>
                    <Button type="button" variant="ghost" size="sm" onClick={() => reopenProblem(linked.id)} className="coarse:h-11">Otwórz ponownie</Button>
                  </div>
                )}
              </div>
            )}
            </>
          ) : (
            <>
              <Button type="button" onClick={onDefect} disabled={busy} className="pressable w-full gap-1.5 coarse:h-11"><TriangleAlert className="size-4" aria-hidden />Dodaj usterkę</Button>
              {linking ? (
                <Field label="Połącz z wpisem">
                  {(p) => (
                    <Select {...p} defaultValue="" onChange={(e) => { if (e.target.value) { onChange({ ...mark, entryId: e.target.value }); setLinking(false); } }} className="w-full">
                      <option value="" disabled>Wybierz wpis…</option>
                      {options.map((e) => <option key={e.id} value={e.id}>{dateLocal(new Date(e.at))} · {e.kind === "problem" ? "usterka" : "wpis"} · {(e.text || "bez opisu").slice(0, 60)}</option>)}
                    </Select>
                  )}
                </Field>
              ) : (
                <Button type="button" variant="outline" onClick={() => setLinking(true)} disabled={options.length === 0} className="pressable w-full gap-1.5 coarse:h-11"><Link2 className="size-4" aria-hidden />Połącz z wpisem</Button>
              )}
            </>
          )}
        </div>
      )}
      <Button type="button" variant="outline" onClick={onDelete} className="pressable w-full text-destructive-ink coarse:h-11"><Trash className="mr-1.5 size-4" aria-hidden />Usuń znacznik</Button>
    </section>
  );
}

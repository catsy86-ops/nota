import { useId, useState, type Ref } from "react";
import { localDayKey } from "@/lib/dayDone";
import { answerLastNumber, useLastUnknown } from "@/lib/ksef/issuedNumbers";
import { useInvoices } from "@/lib/ksef/invoicesStore";
import { nextInvoiceNumber, parseInvoiceNumber } from "@/lib/ksef/numbering";
import { useSeries } from "@/lib/ksef/sellerPrefs";

/** Pytanie o ostatni numer po przywróceniu kopii (krok 2.7), wspólne dla faktury i korekty. `error` = nie wystawiaj. */
export function useLastNumber(kind: "FV" | "FK") {
  const series = useSeries();
  const records = useInvoices();
  const unknown = useLastUnknown(kind, series);
  const [text, setText] = useState("");
  const year = Number(localDayKey().slice(0, 4));
  /** Najwyższy numer, który już jest w aplikacji: ostatni nie może być niższy. */
  const known = parseInvoiceNumber(nextInvoiceNumber(series, year, records.map((r) => r.number), kind))!.seq - 1;
  const last = /^\d{1,6}$/.test(text.trim()) ? Number(text) : NaN;
  const error = !unknown || last >= known ? null
    : Number.isNaN(last) ? "Wpisz końcówkę numeru ostatniej faktury, np. 12. Jeśli w tym roku nie było żadnej, wpisz 0."
      : `W aplikacji jest już numer ${known}, więc ostatni nie może być niższy.`;
  return { kind, unknown, prefix: `${kind}/${series}/${year}/`, text, setText, error, save: () => { if (unknown) answerLastNumber(kind, series, year, last); } };
}

export function LastNumberField({ state, inputRef, className, ...input }: {
  state: ReturnType<typeof useLastNumber>;
  inputRef?: Ref<HTMLInputElement>;
  className: string;
  "data-field"?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  const id = useId();
  if (!state.unknown) return null;
  const what = state.kind === "FV" ? "faktury" : "korekty";
  return (
    <div className="space-y-1.5 rounded-control bg-warning/15 p-2 text-sm text-foreground" data-testid="last-number">
      <p id={`${id}-hint`}>Po przywróceniu kopii może brakować najnowszych faktur. Sprawdź numer ostatniej {what}, żeby się nie powtórzył. Jeśli w tym roku nie było żadnej, wpisz 0.</p>
      <label className="flex items-center gap-2">
        <span className="shrink-0 font-mono">{state.prefix}</span>
        <input {...input} ref={inputRef} aria-label={`Numer ostatniej ${what}`} aria-describedby={[`${id}-hint`, input["aria-describedby"]].filter(Boolean).join(" ")}
          value={state.text} onChange={(e) => state.setText(e.target.value)} inputMode="numeric" maxLength={6} autoComplete="off" className={className} />
      </label>
    </div>
  );
}

import { useState } from "react";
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

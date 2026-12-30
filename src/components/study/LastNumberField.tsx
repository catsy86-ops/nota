import { useId, type Ref } from "react";
import type { useLastNumber } from "./useLastNumber";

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

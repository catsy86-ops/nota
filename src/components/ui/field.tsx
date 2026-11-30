import { useId, type ReactNode } from "react";
import { CircleAlert } from "lucide-react";

import { cn } from "@/lib/utils";

/** Atrybuty, które `Field` podaje polu (`Input`, `textarea`, `select`) — rozsypuje się je na element. */
export type FieldControlProps = {
  id: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
  className?: string;
};

/**
 * W4.6: pole formularza — etykieta nad polem (`ui-label`), podpowiedź pod nim (`ui-hint`), błąd w miejscu podpowiedzi
 * z ikoną (nie tylko kolorem), jednostka jako przyrostek wewnątrz pola. Jedna wysokość pola (`Input`, `h-10`).
 * Dziecko to funkcja, bo `id` i `aria-*` muszą trafić na właściwy element:
 * `<Field label="Kwota" unit="zł">{(p) => <Input {...p} />}</Field>`.
 */
export function Field({ label, optional, hint, error, unit, className, children }: {
  label: ReactNode;
  /** Dopisek „(nieobowiązkowe)” przy etykiecie; dłuższy opis przekaż jako `hint`. */
  optional?: boolean;
  hint?: ReactNode;
  /** Ustawia `aria-invalid` i pojawia się nad podpowiedzią (podpowiedź zostaje — często mówi, jak naprawić). */
  error?: string | null;
  /**
   * Krótki przyrostek w polu (do 3 znaków: „zł”, „kg”, „min”); pole dostaje `pr-10`, a przy `type="number"` traci strzałki
   * przeglądarki (stałyby pod jednostką). Czytnik słyszy jednostkę przez `aria-describedby`. Nie do `date`/`select` ani długich jednostek.
   */
  unit?: string;
  className?: string;
  children: (control: FieldControlProps) => ReactNode;
}) {
  const uid = useId();
  const id = `${uid}-field`;
  const errorId = `${uid}-error`;
  const hintId = `${uid}-hint`;
  const unitId = `${uid}-unit`;
  const describedBy = [error && errorId, unit && unitId, hint && hintId].filter(Boolean).join(" ");
  const control: FieldControlProps = {
    id,
    ...(error ? { "aria-invalid": true as const } : null),
    ...(describedBy ? { "aria-describedby": describedBy } : null),
    ...(unit ? { className: "pr-10 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" } : null),
  };
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="ui-label">
        {label}
        {optional && <span className="font-normal text-muted-foreground"> (nieobowiązkowe)</span>}
      </label>
      {unit ? (
        <div className="relative">
          {children(control)}
          <span id={unitId} className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">{unit}</span>
        </div>
      ) : children(control)}
      {error && (
        <p id={errorId} role="alert" className="flex items-start gap-1.5 text-sm text-destructive-ink">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      )}
      {hint && <p id={hintId} className="ui-hint">{hint}</p>}
    </div>
  );
}

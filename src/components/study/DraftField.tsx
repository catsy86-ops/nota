import { useEffect, useEffectEvent, useState, type ComponentProps, type ReactNode } from "react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Pole zapisywane w miejscu, bez przycisku „Zapisz”: treść robocza trafia do danych przy wyjściu z pola oraz przy
 * zamknięciu karty albo zmianie zakładki (React nie woła wtedy `onBlur`). Bez roboczej treści pokazuje dane, więc
 * zmiana z drugiego telefonu pojawia się od razu. `commit` zwraca komunikat błędu — zła treść zostaje w polu.
 */
export function DraftField({ label, value, commit, instant, unit, hint, before, className, inputClassName, ...input }: {
  label: string;
  /** Zapisana wartość jako tekst; "" = brak. */
  value: string;
  commit: (raw: string) => string | null;
  /** Treść, którą można zapisać od razu przy zmianie (pełna data z kalendarza telefonu). */
  instant?: (raw: string) => boolean;
  unit?: string;
  hint?: ReactNode;
  /** Przycisk przed polem (np. „>”). */
  before?: ReactNode;
  className?: string;
  inputClassName?: string;
} & Omit<ComponentProps<typeof Input>, "value" | "className" | "onChange" | "onBlur">) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function save(raw: string | null) {
    if (raw === null) return;
    const err = raw.trim() === value ? null : commit(raw);
    setError(err);
    if (!err) setDraft(null);
  }
  const flush = useEffectEvent(() => save(draft));
  useEffect(() => () => flush(), []);

  return (
    <Field label={label} unit={unit} hint={hint} error={error} className={cn("min-w-0", className)}>
      {(p) => {
        const field = (
          <Input {...input} {...p} value={draft ?? value} autoComplete="off" className={cn("coarse:h-11", p.className, inputClassName)}
            onChange={(e) => {
              const raw = e.currentTarget.value;
              setDraft(raw);
              if (error) setError(null);
              if (instant?.(raw)) save(raw);
            }}
            onBlur={() => save(draft)} />
        );
        return before ? <div className="flex gap-1">{before}{field}</div> : field;
      }}
    </Field>
  );
}

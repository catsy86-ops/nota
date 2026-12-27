import { Button } from "@/components/ui/button";

/** Wybór jednej odpowiedzi; ponowne stuknięcie czyści. Bez kolorów oceny — to wpis człowieka, nie wynik aplikacji. */
export function Choice<T extends string | number | boolean>({ label, options, value, onChange }: { label: string; options: readonly { value: T; label: string }[]; value: T | undefined; onChange: (v: T | undefined) => void }) {
  return (
    <div className="space-y-1.5" role="group" aria-label={label}>
      <p className="ui-label" aria-hidden>{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <Button key={String(o.value)} type="button" variant="chip" size="chip-md" aria-pressed={value === o.value}
            onClick={() => onChange(value === o.value ? undefined : o.value)}
            className={value === o.value ? "font-medium" : "text-muted-foreground"}>
            {o.label[0].toUpperCase() + o.label.slice(1)}
          </Button>
        ))}
      </div>
    </div>
  );
}

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/**
 * C1: jedno pole wyboru z listy dla całej aplikacji. To natywny `<select>`: na telefonie otwiera systemową listę, działa
 * z klawiatury i nic nie waży w paczce. Obrys, zaokrąglenie i fokus jak w `Input`; szerokość i układ daje wywołujący.
 * `md` stoi w formularzu obok `Input` (h-10), `sm` w paskach narzędzi, filtrach i wierszach list (h-9). Na dotyku oba mają 44 px.
 */
const selectVariants = cva(
  "min-w-0 max-w-full rounded-control border border-input bg-background text-sm text-foreground transition-colors duration-fast ease-std hover:border-muted-foreground/60 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:border-border disabled:text-faint aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/40 coarse:h-11",
  {
    variants: { size: { md: "h-10 px-3", sm: "h-9 px-2" } },
    defaultVariants: { size: "md" },
  },
);

/** `size` to rozmiar pola, nie liczba widocznych wierszy natywnego `<select size>`. */
type SelectProps = Omit<React.ComponentProps<"select">, "size"> & VariantProps<typeof selectVariants>;

const Select = React.forwardRef<HTMLSelectElement, SelectProps>(({ className, size, ...props }, ref) => (
  <select ref={ref} className={cn(selectVariants({ size }), className)} {...props} />
));
Select.displayName = "Select";

export { Select };

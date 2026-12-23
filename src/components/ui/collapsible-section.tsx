import { useId, useState, type ReactNode } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Sekcja domyślnie zwinięta: przycisk z licznikiem i strzałką, treść rysowana dopiero po otwarciu. */
export function CollapsibleSection({ label, icon: Icon, heading, small = false, className, children, ...rest }: {
  /** Nazwa sekcji dla czytnika ekranu. */
  label: string;
  icon: LucideIcon;
  /** Napis na przycisku, zwykle nazwa z licznikiem. */
  heading: ReactNode;
  small?: boolean;
  className?: string;
  children: ReactNode;
  "data-testid"?: string;
}) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  return (
    <section aria-label={label} className={className} {...rest}>
      <Button type="button" variant="ghost" size="sm" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((o) => !o)}
        className={cn("-ml-2 gap-1.5 text-muted-foreground coarse:h-11", small ? "h-7 px-2 text-xs font-normal [&_svg]:size-3.5" : "[&_svg]:size-4")}>
        <Icon aria-hidden />
        {heading}
        <ChevronDown className={cn("transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
      </Button>
      {open && <div id={bodyId}>{children}</div>}
    </section>
  );
}

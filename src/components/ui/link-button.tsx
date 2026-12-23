import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Przycisk, który wygląda jak tekst: tytuł wiersza otwierający notatkę, link w zdaniu, cytat. Krój i kolor bierze
 * z otoczenia — inaczej niż `Button variant="link"`, który ma własny rozmiar i akcent.
 */
export const LinkButton = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(({ className, ...props }, ref) => (
  <button ref={ref} type="button" className={cn("max-w-full rounded-control text-left outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-ring disabled:no-underline coarse:min-h-11", className)} {...props} />
));
LinkButton.displayName = "LinkButton";

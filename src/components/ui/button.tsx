import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import type { VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button-variants";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Trwa zapis lub wczytywanie: kółko zamiast pierwszej ikony, przycisk nieaktywny i `aria-busy`.
   *  Etykieta zostaje, więc szerokość nie skacze. Z `asChild` nie działa (Slot ma jedno dziecko). */
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, disabled, children, ...props }, ref) => {
    if (asChild) {
      return <Slot className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} {...{ disabled }}>{children}</Slot>;
    }
    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {loading && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />}
        {loading ? React.Children.toArray(children).filter((c, i) => !(i === 0 && React.isValidElement(c) && typeof c.type !== "string")) : children}
      </button>
    );
  },
);
Button.displayName = "Button";

export { Button };

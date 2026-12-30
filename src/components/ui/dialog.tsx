import { BottomSheetMarker } from "@/lib/bottomSheets";
import { useModalOpenMark } from "@/hooks/useModalOpenMark";
import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { OVERLAY_FADE } from "./overlay-motion";
import { cn } from "@/lib/utils";
import { FocusReturn } from "@/components/ui/focus-return";
import { returnFocus } from "@/components/ui/return-focus";
import { OverlayBack } from "@/components/ui/overlay-back";

const Dialog = DialogPrimitive.Root;

const DialogTrigger = DialogPrimitive.Trigger;

const DialogPortal = DialogPrimitive.Portal;

const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => {
  useModalOpenMark();
  return (
    <DialogPrimitive.Overlay
      ref={ref}
      className={cn(
        "fixed inset-0 z-modal bg-foreground/30 dark:bg-black/60", OVERLAY_FADE,
        className,
      )}
      {...props}
    />
  );
});
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

/** Klik w dymek (Cofnij, przypomnienie) nie jest „poza oknem” — nie zamyka edytora. */
const fromToast = (e: Event) => !!(e.target as Element | null)?.closest?.("[data-sonner-toaster]");

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    /** Na telefonie (`phone:`, także w poziomie) okno wysuwa się od dołu jak arkusz. Opt-in, bo część okien sama ustawia
     *  pełny ekran — formularze używają `ResponsiveDialogContent` (ui/responsive-dialog.tsx), które to włącza. */
    sheet?: boolean;
  }
>(({ className, children, onInteractOutside, onCloseAutoFocus, sheet = false, ...props }, ref) => {
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const openerRef = React.useRef<HTMLElement | null>(null);
  return (
  <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Content
      ref={ref}
      onInteractOutside={(e) => {
        if (fromToast(e)) e.preventDefault();
        onInteractOutside?.(e);
      }}
      onCloseAutoFocus={(e) => { onCloseAutoFocus?.(e); returnFocus(e, openerRef); }}
      className={cn(
        // Bez `slide-*`: w Tailwind 4 środkuje osobna właściwość `translate`, a te klasy dodawały drugie przesunięcie w `transform`.
        "fixed left-[50%] top-[calc((100dvh-var(--kb-inset,0px))/2)] z-modal grid grid-cols-[minmax(0,1fr)] w-full max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 border bg-background p-6 max-h-[calc(100dvh-2rem-var(--kb-inset,0px))] overflow-y-auto max-sm:max-w-[calc(100%-2rem)] [border-radius:var(--overlay-radius,var(--r-card))] [border-color:var(--overlay-border,var(--border))] [box-shadow:var(--overlay-shadow,var(--elevation-3))] ease-out-soft data-[state=open]:duration-base data-[state=closed]:duration-fast data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-[0.97] data-[state=open]:zoom-in-[0.97]",
        sheet && "phone:max-w-none phone:rounded-b-none phone:top-auto phone:bottom-(--kb-inset,0px) phone:max-h-sheet phone:translate-y-0 phone:overflow-y-auto phone:rounded-t-[var(--overlay-radius,var(--r-card))] phone:border-x-0 phone:border-b-0 phone:pb-[max(1.5rem,env(safe-area-inset-bottom))] phone:data-[state=closed]:slide-out-to-bottom phone:data-[state=open]:slide-in-from-bottom phone:data-[state=closed]:zoom-out-100 phone:data-[state=open]:zoom-in-100",
        className,
      )}
      data-dialog-sheet={sheet || undefined}
      {...props}
    >
      <FocusReturn openerRef={openerRef} />
      {sheet && <BottomSheetMarker />}
      {children}
      <OverlayBack closeRef={closeRef} />
      {/* `--close-inset`: okno na cały ekran podaje wysokość paska stanu, inaczej × ląduje w APK pod zegarem. */}
      <DialogPrimitive.Close ref={closeRef} className="absolute right-3 top-3 mt-(--close-inset,0px) z-raised inline-flex size-8 items-center justify-center rounded-control text-muted-foreground ring-offset-background transition-colors duration-fast hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none coarse:h-11 coarse:w-11 coarse:right-2 coarse:top-2 coarse:after:absolute coarse:after:-inset-2 coarse:after:content-['']">
        <X className="size-4 coarse:size-5 coarse:text-foreground" />
        <span className="sr-only">Zamknij</span>
      </DialogPrimitive.Close>
    </DialogPrimitive.Content>
  </DialogPortal>
  );
});
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col gap-1.5 text-left", className)} {...props} />
);
DialogHeader.displayName = "DialogHeader";

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div data-dialog-footer className={cn("flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2", className)} {...props} />
);
DialogFooter.displayName = "DialogFooter";

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn("title-section [font-family:var(--overlay-title-font,inherit)]", className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn("text-sm text-muted-foreground", className)} {...props} />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};

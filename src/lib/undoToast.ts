import type { CSSProperties } from "react";
import { toast } from "@/lib/notify";
import { logDiag } from "@/lib/diagnostics";
import { undoToastDuration } from "@/lib/siteMode";

interface UndoToastOptions {
  description?: string;
  /** icon rendered before the message (emoji or single char) */
  icon?: string;
  /** milliseconds before the toast disappears; defaults to 5000 (tryb budowa: co najmniej 8000) */
  duration?: number;
  /** Stałe id: kolejny dymek z tym samym id zastępuje poprzedni zamiast się układać w stos. */
  id?: string;
}

/**
 * Show a toast with an "Undo" (Cofnij) action button.
 * Fires the `undo` callback exactly once — clicking Cofnij closes the toast
 * and rolls back the destructive action.
 */
export function toastWithUndo(
  message: string,
  undo: () => unknown,
  opts: UndoToastOptions = {}
) {
  let called = false;
  const duration = undoToastDuration(opts.duration ?? 5000);
  const id = toast(message, {
    ...(opts.id ? { id: opts.id } : {}),
    description: opts.description,
    icon: opts.icon,
    duration,
    // Cienki pasek upływu czasu na dole dymka (patrz `.toast-undo` w index.css).
    className: "toast-undo",
    style: { "--toast-ms": `${duration}ms` } as CSSProperties,
    action: {
      label: "Cofnij",
      onClick: () => {
        if (called) return;
        called = true;
        toast.dismiss(id);
        const failed = (err: unknown) => {
          logDiag("error", "undoToast", "Cofnięcie nie powiodło się", err);
          toast.error("Nie udało się cofnąć");
        };
        // `undo` bywa asynchroniczne (zwraca obietnicę) — „Cofnięto” dopiero po skończeniu.
        let result: unknown;
        try { result = undo(); } catch (err) { failed(err); return; }
        if (result instanceof Promise) result.then(() => toast.success("Cofnięto"), failed);
        else toast.success("Cofnięto");
      },
    },
  });
  return id;
}

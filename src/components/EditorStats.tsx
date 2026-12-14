import { memo, useDeferredValue, useEffect, useId, useMemo, useState, type RefObject } from "react";
import { Info, Type } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";
import { isTextControlFocused, type TextControl } from "@/lib/textControl";
import { statsLabel } from "@/lib/textStats";

const SELECTION_EVENTS = ["selectionchange", "select", "keyup", "mouseup", "touchend", "input"] as const;

/**
 * Licznik pod polem treści: słowa, znaki, czas czytania — a przy zaznaczeniu
 * liczby dla zaznaczenia. Osobny podkomponent: zaznaczanie myszą przerysowuje
 * tylko ten wiersz, nie całą kartę. Treść jest „odroczona”, więc pisanie nie
 * czeka na liczenie przy długich notatkach.
 */
export const EditorStats = memo(function EditorStats({
  textareaRef,
  value,
  className,
}: {
  textareaRef: RefObject<TextControl | null>;
  value: string;
  className?: string;
}) {
  const [sel, setSel] = useState<[number, number]>([0, 0]);
  const deferred = useDeferredValue(value);

  useEffect(() => {
    function read(e: Event) {
      const ta = textareaRef.current;
      if (!ta || ((e.target as unknown) !== ta && e.type !== "selectionchange")) return;
      if (!isTextControlFocused(ta)) return;
      const a = ta.selectionStart;
      const b = ta.selectionEnd;
      setSel((prev) => (prev[0] === a && prev[1] === b ? prev : [a, b]));
    }
    for (const t of SELECTION_EVENTS) document.addEventListener(t, read, true);
    return () => { for (const t of SELECTION_EVENTS) document.removeEventListener(t, read, true); };
  }, [textareaRef]);

  const label = useMemo(() => statsLabel(deferred, sel[0], sel[1]), [deferred, sel]);

  return <span data-testid="editor-stats" className={cn("truncate", className)}>{label}</span>;
});

/**
 * Wiersz licznika pod edytorem. Na komputerze widoczny zawsze, z ikoną „T”. Na telefonie (poniżej `sm`) to tylko
 * przycisk „i”, a liczby pokazują się po stuknięciu: pod edytorem w ręku liczy się miejsce, a licznik jest rzadko
 * potrzebny (plan wyglądu 2026-12-13, Faza 2). Przełącznik w CSS (`max-sm:`), bez nasłuchu szerokości ekranu.
 */
export function EditorStatsLine({
  textareaRef,
  value,
  className,
}: {
  textareaRef: RefObject<TextControl | null>;
  value: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className={cn("flex min-w-0 items-center gap-1 text-2xs text-muted-foreground", className)}>
      <IconButton size="sm" className="sm:hidden" aria-label="Licznik słów" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <Info className="size-4" aria-hidden />
      </IconButton>
      <span id={id} className={cn("flex min-w-0 items-center gap-1 whitespace-nowrap", !open && "max-sm:hidden")}>
        <Type className="size-3.5 shrink-0 max-sm:hidden" aria-hidden />
        <EditorStats textareaRef={textareaRef} value={value} />
      </span>
    </span>
  );
}

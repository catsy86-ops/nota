import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useMemo, useState } from "react";
import { AnimatePresence, m as motion } from "framer-motion";
import { X } from "lucide-react";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import { useNotesContext } from "@/hooks/NotesProvider";
import { InstallAppButton } from "@/components/InstallAppButton";
import { ApkDownloadButton } from "@/components/ApkDownloadButton";
import { usedLongEnough } from "@/lib/installPrompt";
import { POWLOKA } from "@/lib/storage/names";

const DISMISS_KEY = POWLOKA.installBannerDismissed;

function readDismissed(): boolean {
  try { return localStorage.getItem(DISMISS_KEY) === "1"; } catch { return false; }
}

/**
 * Zaproszenie do instalacji na telefonie (tylko wąskie ekrany). Przycisk
 * w menu „Więcej” jest za mało widoczny; baner znika po instalacji albo
 * po zamknięciu — wtedy instalacja zostaje w „Więcej”. `ready`: dopiero
 * gdy ktoś już notuje — przy pierwszym wejściu konkurował z pustym widokiem;
 * do tego trzy dni używania (`usedLongEnough`). Na iPhonie od pierwszej notatki, bo Safari może ją usunąć po tygodniu (4.2). Jeden wiersz: cały napis jest przyciskiem.
 */
export function InstallBanner({ ready }: { ready: boolean }) {
  const { canInstall, isIos } = usePwaInstall();
  const { notes } = useNotesContext();
  const [dismissed, setDismissed] = useState(readDismissed);
  const show = (ready || (isIos && notes.length > 0)) && canInstall && !dismissed;
  const longEnough = useMemo(() => show && (isIos || usedLongEnough(notes)), [show, isIos, notes]);

  const dismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(DISMISS_KEY, "1"); } catch { /* ignore */ }
  };

  return (
    <AnimatePresence>
      {show && longEnough && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, height: 0 }}
          className={cn(cardVariant("status", "info"), "md:hidden flex items-center bg-primary/5 pr-1")}
        >
          <InstallAppButton variant="compact" onDone={dismiss} />
          <ApkDownloadButton variant="compact" />
          <button type="button" onClick={dismiss} aria-label="Ukryj baner instalacji" className="grid size-11 shrink-0 place-items-center rounded-field text-muted-foreground hover:text-foreground">
            <X className="size-4" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

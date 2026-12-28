import type { ReactNode } from "react";
import { Download, CircleCheck, Share, SquarePlus, EllipsisVertical, WifiOff, MonitorDown } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { openSettingsTab } from "@/lib/settingsDeepLink";

type Step = { icon: ReactNode; text: ReactNode };

const STEP_ICON = "size-7 shrink-0 rounded-field bg-muted flex items-center justify-center text-primary-ink";

function manualSteps(isIos: boolean, isAndroid: boolean): { intro: string; steps: Step[] } {
  if (isIos) {
    return {
      intro: "Na iPhonie instaluje się ręcznie, w Safari:",
      steps: [
        { icon: <Share className="size-4" />, text: <>Dotknij przycisku <strong>Udostępnij</strong> na pasku Safari.</> },
        { icon: <SquarePlus className="size-4" />, text: <>Wybierz <strong>„Do ekranu początkowego”</strong>.</> },
        { icon: <CircleCheck className="size-4" />, text: <>Potwierdź przyciskiem <strong>Dodaj</strong>.</> },
      ],
    };
  }
  if (isAndroid) {
    return {
      intro: "Przeglądarka nie pokazała okna instalacji — zrób to z jej menu:",
      steps: [
        { icon: <EllipsisVertical className="size-4" />, text: <>Otwórz menu przeglądarki <strong>⋮</strong> (prawy górny róg).</> },
        { icon: <Download className="size-4" />, text: <>Wybierz <strong>„Zainstaluj aplikację”</strong> albo <strong>„Dodaj do ekranu głównego”</strong>.</> },
        { icon: <CircleCheck className="size-4" />, text: <>Potwierdź — ikona N pojawi się na ekranie głównym.</> },
      ],
    };
  }
  return {
    intro: "Zainstaluj z paska adresu przeglądarki (Chrome, Edge):",
    steps: [
      { icon: <MonitorDown className="size-4" />, text: <>Kliknij ikonę <strong>instalacji</strong> po prawej stronie paska adresu.</> },
      { icon: <CircleCheck className="size-4" />, text: <>Potwierdź <strong>Zainstaluj</strong>. Na telefonie otwórz tę stronę i użyj tego samego przycisku.</> },
    ],
  };
}

export function InstallSteps({ steps }: { steps: Step[] }) {
  return (
    <ol className="space-y-3 pt-1 text-left text-sm text-foreground">
      {steps.map((step, i) => (
        <li key={i} className="flex items-start gap-3">
          <span className={STEP_ICON}>{step.icon}</span>
          <span className="pt-1">{step.text}</span>
        </li>
      ))}
    </ol>
  );
}

/** Dodanie do ekranu początkowego na iPhonie — te same kroki w oknie instalacji i w samouczku. */
export const IosInstallSteps = () => <InstallSteps steps={manualSteps(true, false).steps} />;

/** Okno z krokami instalacji tam, gdzie przeglądarka nie pokazuje własnego (`InstallAppButton`, ładowane leniwie). */
export default function InstallHelpDialog({ isIos, isAndroid, onClose }: { isIos: boolean; isAndroid: boolean; onClose: () => void }) {
  const help = manualSteps(isIos, isAndroid);
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Download className="size-5 text-primary-ink" /> Zainstaluj NOTKI
          </DialogTitle>
          <DialogDescription>{help.intro}</DialogDescription>
        </DialogHeader>
        {isIos && (
          <div className="space-y-2 rounded-field bg-muted/60 p-3 text-sm" data-testid="install-ios-backup">
            <p>Masz tu już notatki? Najpierw zrób kopię. Aplikacja z ekranu początkowego ma osobną pamięć, więc na starcie wczytasz w niej ten plik.</p>
            <Button type="button" variant="outline" size="sm" className="coarse:h-11" onClick={() => {
              onClose();
              void import("@/lib/backup/actions").then((m) => m.exportNow(async () => { openSettingsTab("backup"); return false; }));
            }}>Zrób kopię</Button>
          </div>
        )}
        <InstallSteps steps={help.steps} />
        <p className="ui-hint flex items-center gap-2 border-t border-border/60 pt-3">
          <WifiOff className="size-3.5 shrink-0" />
          {isIos ? "W Safari notatki mogą zniknąć po tygodniu bez zaglądania. W aplikacji z ekranu zostają." : "Zainstalowana aplikacja działa bez internetu — notatki są zapisane na urządzeniu."}
        </p>
      </DialogContent>
    </Dialog>
  );
}

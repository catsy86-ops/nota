import { Bell, CircleCheck, Download, FolderInput, Save, Smartphone } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { InstallSteps } from "@/components/InstallHelpDialog";
import { openSettingsTab } from "@/lib/settingsDeepLink";

/** Stały adres najnowszego wydania: plik na GitHub Releases musi się zawsze nazywać `notki.apk`. */
export const APK_URL = "https://github.com/catsy86-ops/nota/releases/latest/download/notki.apk";

const STEPS = [
  { icon: <Save className="size-4" />, text: <>Zrób kopię, jeśli masz tu już notatki. Aplikacja ma <strong>osobną pamięć</strong> i zaczyna pusta.</> },
  { icon: <Download className="size-4" />, text: <>Pobierz plik i otwórz go na telefonie. Android zapyta o zgodę na instalację z tej przeglądarki.</> },
  { icon: <CircleCheck className="size-4" />, text: <>Potwierdź <strong>Zainstaluj</strong>. Nowszą wersję instalujesz tak samo, dane w aplikacji zostają.</> },
  { icon: <FolderInput className="size-4" />, text: <>W aplikacji wybierz <strong>„Wczytaj plik kopii”</strong>.</> },
];

/** Okno pobrania APK (`ApkDownloadButton`, ładowane leniwie). */
export default function ApkDownloadDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Smartphone className="size-5 text-primary-ink" aria-hidden /> NOTKI na Androida
          </DialogTitle>
          <DialogDescription>Aplikacja do zainstalowania z pliku APK, na Androida 8 i nowsze.</DialogDescription>
        </DialogHeader>
        <InstallSteps steps={STEPS} />
        <div className="flex flex-wrap gap-2">
          <Button asChild className="flex-1 coarse:h-11">
            <a href={APK_URL} rel="noopener noreferrer"><Download className="size-4" aria-hidden />Pobierz APK</a>
          </Button>
          <Button type="button" variant="outline" className="flex-1 coarse:h-11" onClick={() => {
            onClose();
            void import("@/lib/backup/actions").then((m) => m.exportNow(async () => { openSettingsTab("backup"); return false; }));
          }}>Zrób kopię</Button>
        </div>
        <p className="ui-hint flex items-start gap-2 border-t border-border/60 pt-3">
          <Bell className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Przypomnienia przychodzą także wtedy, gdy aplikacja jest zamknięta. Plik ma ok. 25 MB i pobiera się z GitHuba.
        </p>
      </DialogContent>
    </Dialog>
  );
}

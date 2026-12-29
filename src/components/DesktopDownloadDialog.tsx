import { Bell, CircleCheck, Download, FolderInput, Monitor, Save } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { InstallSteps } from "@/components/InstallHelpDialog";
import { DESKTOP_URL } from "@/lib/native/apkRelease";
import { openSettingsTab } from "@/lib/settingsDeepLink";

const STEPS = [
  { icon: <Save className="size-4" />, text: <>Zrób kopię, jeśli masz tu już notatki. Aplikacja ma <strong>osobną pamięć</strong> i zaczyna pusta.</> },
  { icon: <Download className="size-4" />, text: <>Pobierz plik i otwórz go. Windows może ostrzec, że nie zna wydawcy: wybierz <strong>Więcej informacji</strong>, potem <strong>Uruchom mimo to</strong>.</> },
  { icon: <CircleCheck className="size-4" />, text: <>Aplikacja zainstaluje się i otworzy sama. Nowszą wersję instalujesz tak samo, dane zostają.</> },
  { icon: <FolderInput className="size-4" />, text: <>W aplikacji wybierz <strong>„Wczytaj plik kopii”</strong>.</> },
];

/** Okno pobrania aplikacji na komputer (`DesktopDownloadButton`, ładowane leniwie). */
export default function DesktopDownloadDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Monitor className="size-5 text-primary-ink" aria-hidden /> NOTKI na komputer
          </DialogTitle>
          <DialogDescription>Osobna aplikacja na Windows 10 i 11, działa bez internetu.</DialogDescription>
        </DialogHeader>
        <InstallSteps steps={STEPS} />
        <div className="flex flex-wrap gap-2">
          <Button asChild className="flex-1 coarse:h-11">
            <a href={DESKTOP_URL} rel="noopener noreferrer"><Download className="size-4" aria-hidden />Pobierz</a>
          </Button>
          <Button type="button" variant="outline" className="flex-1 coarse:h-11" onClick={() => {
            onClose();
            void import("@/lib/backup/actions").then((m) => m.exportNow(async () => { openSettingsTab("backup"); return false; }));
          }}>Zrób kopię</Button>
        </div>
        <p className="ui-hint flex items-start gap-2 border-t border-border/60 pt-3">
          <Bell className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Przypomnienia przychodzą, gdy aplikacja jest otwarta, także zminimalizowana. Plik pobiera się z GitHuba.
        </p>
      </DialogContent>
    </Dialog>
  );
}

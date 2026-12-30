import { SYNC_FILE_ID } from "./syncFileId";
import { FileDown, GitMerge } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { exportSyncFile, importSyncFile, SyncFileTooBig } from "@/lib/yjsFileSync";
import { Section } from "./SettingsShared";
import { pluralPl } from "@/lib/plural";

async function exportSyncNow() {
  try {
    await exportSyncFile();
    toast.success("Plik synchronizacji pobrany — wczytaj go na drugim urządzeniu");
  } catch (err) {
    if (err instanceof SyncFileTooBig) {
      toast.error("Danych jest za dużo na plik synchronizacji", { description: `Plik miałby ${Math.ceil(err.size / 1024 / 1024)} MB, a drugie urządzenie wczyta najwyżej 100 MB. Połącz urządzenia kodem w Synchronizacji.` });
      return;
    }
    toast.error("Nie udało się zapisać pliku synchronizacji");
  }
}

const newNotesLabel = (n: number) => `${n} ${pluralPl(n, ["nowa notatka", "nowe notatki", "nowych notatek"])}`;
const removedLabel = (n: number) => `${n} ${pluralPl(n, ["notatka usunięta", "notatki usunięte", "notatek usuniętych"])} na drugim urządzeniu`;

async function mergeSyncNow() {
  try {
    const { newNotes, removedNotes, copied } = await importSyncFile();
    const counts = [newNotes ? newNotesLabel(newNotes) : null, removedNotes ? removedLabel(removedNotes) : null].filter(Boolean).join(", ");
    toast.success(counts ? `Scalono — ${counts}` : "Scalono — zmiany z pliku są już w notatkach", {
      description: copied ? "Stan sprzed scalenia: Kopia i dane → Kopie dzienne na tym urządzeniu." : "Kopia stanu sprzed scalenia nie powstała: brakuje miejsca albo ta przeglądarka jej nie obsługuje.",
      duration: removedNotes ? 15_000 : 8_000,
    });
  } catch (err) {
    if (err instanceof Error && err.message !== "Nie wybrano pliku") {
      toast.error("Nie udało się scalić pliku: " + err.message);
    }
  }
}

/** Sekcja „Synchronizacja przez plik” — przeniesiona z Dane do karty Sync (faza 2a: cała synchronizacja w jednym miejscu). */
export function SyncFileSection() {
  return (
      <Section title="Synchronizacja przez plik">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Button id={SYNC_FILE_ID} onClick={exportSyncNow} variant="outline" className="gap-2">
            <FileDown className="size-4" /> Zapisz plik synchronizacji
          </Button>
          <Button onClick={mergeSyncNow} variant="outline" className="gap-2">
            <GitMerge className="size-4" /> Scal z pliku
          </Button>
        </div>
        <p className="ui-hint mt-1.5">
          Przenosi zmiany między urządzeniami bez połączenia na żywo. Scalanie łączy dane z obu stron. To, co usunięto albo zmieniono na drugim urządzeniu, zmieni się też tutaj, dlatego wcześniej zapisuje się kopia obecnego stanu. Używaj świeżych plików: bardzo stary może przywrócić dawno usuniętą notatkę.
        </p>
      </Section>
  );
}

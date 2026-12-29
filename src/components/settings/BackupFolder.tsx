import { useEffect, useState, type ReactNode } from "react";
import { FolderCheck, FolderX, Folder } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { exportNow } from "@/lib/backup/actions";
import type { BackupFolderState } from "@/lib/native/backupFolder";
import { cn } from "@/lib/utils";
import { Section } from "./SettingsShared";

const load = () => import("@/lib/native/backupFolder");

/** APK: codzienna kopia do folderu telefonu, która zostaje po odinstalowaniu aplikacji. `lastWrite` — wiersz „Ostatni zapis”, liczony od nowa po zapisie. */
export function BackupFolder({ sealed, lastWrite }: { sealed: boolean; lastWrite: () => ReactNode }) {
  const [folder, setFolder] = useState<BackupFolderState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { load().then((m) => m.backupFolderStatus()).then(setFolder, () => setFolder(null)); }, []);
  if (!folder) return null;

  async function pick() {
    setBusy(true);
    try {
      const next = await (await load()).pickBackupFolder();
      const changed = next.ready && (!folder?.ready || next.name !== folder.name);
      setFolder(next);
      // Pierwsza kopia od razu: od niej wiadomo, że folder działa.
      if (changed) await exportNow(async () => true);
    } catch {
      toast.error("Nie udało się wybrać folderu");
    } finally {
      setBusy(false);
    }
  }

  async function forget() {
    try {
      await (await load()).forgetBackupFolder();
      setFolder({ chosen: false, ready: false, name: "" });
      toast("Kopia do folderu wyłączona", { description: "Zapisane pliki zostają w folderze." });
    } catch {
      toast.error("Nie udało się wyłączyć kopii do folderu");
    }
  }

  const lost = folder.chosen && !folder.ready;
  const Icon = folder.ready ? FolderCheck : lost ? FolderX : Folder;
  return (
    <Section title="Kopia w folderze telefonu">
      <div className={cn(cardVariant("inset"), "space-y-2 p-3 text-xs")} data-testid="backup-folder">
        <div className="flex items-start gap-2">
          <Icon className={cn("size-4 shrink-0", folder.ready ? "text-success-ink" : lost ? "text-warning-ink" : "text-muted-foreground")} />
          <p className="text-foreground" role={lost ? "alert" : undefined}>
            {folder.ready ? <>Raz dziennie, przy otwarciu aplikacji, kopia trafia do folderu <span className="font-semibold">{folder.name}</span>. Zostaje 7 ostatnich dni.</>
              : lost ? "Kopie do folderu się nie zapisują: telefon cofnął dostęp albo folder zniknął. Wybierz folder jeszcze raz."
              : "Wybierz folder, np. nowy „NOTKI” w Dokumentach. Raz dziennie zapisze się tam kopia, która zostanie w telefonie także po odinstalowaniu aplikacji."}
          </p>
        </div>
        {folder.ready && lastWrite()}
        {!sealed && (
          <p className="text-muted-foreground">Bez hasła kopię przeczyta każdy, kto otworzy ten folder. Hasło ustawisz wyżej, w „Szyfrowanie kopii”.</p>
        )}
        <p className="text-muted-foreground">Po ponownej instalacji: „Przywróć z pliku kopii” i najnowszy plik, a potem wybierz folder od nowa. Zgubiony telefon zabiera folder ze sobą, więc czasem wyślij kopię także poza telefon.</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" className="coarse:min-h-11" disabled={busy} onClick={() => void pick()}>
            {busy ? "Zapisuję…" : folder.ready ? "Zmień folder" : lost ? "Wybierz folder jeszcze raz" : "Wybierz folder"}
          </Button>
          {folder.chosen && <Button size="sm" variant="ghost" className="coarse:min-h-11" disabled={busy} onClick={() => void forget()}>Wyłącz</Button>}
        </div>
      </div>
    </Section>
  );
}

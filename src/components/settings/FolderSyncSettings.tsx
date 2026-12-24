import { FolderSync } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { pluralPl } from "@/lib/plural";
import { timeHm } from "@/lib/dateFormat";
import { disconnectFolder, grantPermission, pickFolder, syncNow, useFolderSyncState, type FolderSyncState } from "@/lib/folderSync/controller";
import { Section } from "./SettingsShared";

/** Jedno zdanie o ostatnim przebiegu: co się zmieniło, bez technicznych nazw. */
function lastSummary(s: FolderSyncState): string {
  if (!s.last || !s.lastAt) return "Jeszcze nie zsynchronizowano.";
  const r = s.last;
  const parts: string[] = [];
  if (r.written) parts.push(`${r.written} ${pluralPl(r.written, ["plik zapisany", "pliki zapisane", "plików zapisanych"])}`);
  if (r.imported) parts.push(`${r.imported} ${pluralPl(r.imported, ["notatka zmieniona z dysku", "notatki zmienione z dysku", "notatek zmienionych z dysku"])}`);
  if (r.created) parts.push(`${r.created} ${pluralPl(r.created, ["nowa notatka", "nowe notatki", "nowych notatek"])} z plików`);
  if (r.trashed) parts.push(`${r.trashed} do kosza (plik usunięty)`);
  if (r.conflicts) parts.push(`${r.conflicts} ${pluralPl(r.conflicts, ["konflikt", "konflikty", "konfliktów"])} — wersja z dysku w historii notatki`);
  if (r.privateFiles) parts.push(`${r.privateFiles} ${pluralPl(r.privateFiles, ["plik notatki prywatnej pominięty", "pliki notatek prywatnych pominięte", "plików notatek prywatnych pominiętych"])} — został na dysku bez hasła, usuń go, jeśli nie jest potrzebny`);
  if (r.deferred) parts.push(`${r.deferred} czeka na zamknięcie edytora`);
  if (r.failed) parts.push(`${r.failed} ${pluralPl(r.failed, ["pliku", "plików", "plików"])} nie udało się zapisać — spróbuję w następnym przebiegu`);
  return `O ${timeHm(s.lastAt)}: ${parts.length ? parts.join(", ") : "bez zmian"}.`;
}

/** Faza 7: folder `.md` na dysku w obie strony (za flagą `diskFolder`). */
export function FolderSyncSettings() {
  const s = useFolderSyncState();
  if (s.phase === "unsupported") {
    return (
      <Section title="Folder z notatkami na dysku">
        <p className="ui-hint">Niedostępne w tej przeglądarce. Folder działa w Chrome i Edge na komputerze.</p>
      </Section>
    );
  }

  async function handlePick() {
    if (await pickFolder()) toast.success("Folder podłączony — notatki zapisują się w nim jako pliki .md");
  }
  async function handleGrant() {
    if (!(await grantPermission())) toast.error("Bez zgody przeglądarki folder nie zsynchronizuje się", { description: "Stuknij „Zezwól” jeszcze raz i wybierz „Zezwalaj przy każdej wizycie”." });
  }
  async function handleDisconnect() {
    await disconnectFolder();
    toast("Folder odłączony. Pliki na dysku zostały nietknięte.");
  }

  return (
    <Section title="Folder z notatkami na dysku">
      <div className={cn(cardVariant("inset"), "p-3 text-xs space-y-2")} data-testid="folder-sync">
        <div className="flex items-start gap-2">
          <FolderSync className="size-4 text-muted-foreground shrink-0 mt-0.5" aria-hidden />
          <p className="text-foreground">
            {s.folderName
              ? <>Notatki są plikami .md w folderze <span className="font-semibold">{s.folderName}</span>. Zmiany idą w obie strony: z aplikacji do plików i z plików (np. z Obsidiana) do aplikacji. Gdy obie strony zmienią tę samą notatkę, w pliku zostaje wersja z aplikacji, a wersja z dysku trafia do historii notatki.</>
              : "Wybierz folder na komputerze: każda notatka będzie w nim plikiem .md, a foldery notatek — katalogami. Notatki prywatne i kosz zostają tylko w aplikacji."}
          </p>
        </div>
        {s.folderName && (
          <p className="text-muted-foreground" role="status">
            {s.phase === "syncing" ? "Synchronizuję…" : s.phase === "needs-permission" ? "Przeglądarka potrzebuje zgody na ten folder." : s.phase === "error" ? `Nie udało się: ${s.error}` : lastSummary(s)}
          </p>
        )}
        {!s.folderName && <Button size="sm" variant="outline" onClick={() => void handlePick()} className="w-full">Wybierz folder</Button>}
        {s.phase === "needs-permission" && <Button size="sm" onClick={() => void handleGrant()} className="w-full">Zezwól na dostęp do folderu</Button>}
        {s.folderName && s.phase !== "needs-permission" && (
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => void syncNow()} disabled={s.phase === "syncing"} className="flex-1">Synchronizuj teraz</Button>
            <Button size="sm" variant="ghost" onClick={() => void handleDisconnect()} className="flex-1">Odłącz folder</Button>
          </div>
        )}
      </div>
    </Section>
  );
}

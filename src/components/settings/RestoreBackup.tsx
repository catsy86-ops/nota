import { useEffect, useState } from "react";
import { toast } from "sonner";
import { dateTimeFull } from "@/lib/dateFormat";
import { BACKUP_TOAST } from "@/lib/backupReminder";
import { Input } from "@/components/ui/input";
import { Database } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Checkbox } from "@/components/ui/checkbox";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { backupIssues, describeBackupIssues } from "@/lib/backup/parse";
import { restoreScope } from "@/lib/backup/merge";
import { backupPreview, describeBackupPreview } from "@/lib/backup/preview";
import { describePrivatePlan, privatePlan } from "@/lib/backup/privatePlan";
import { describeBackupSkipped } from "@/lib/backupSkipped";
import { restoreSections, useRestoreBackup } from "./useRestoreBackup";

/**
 * Przywracanie w dwóch krokach: najpierw plik jest tylko czytany, potem
 * użytkownik widzi, co w nim jest, i wybiera sekcje poza notatkami. Stan i kroki — `useRestoreBackup`.
 */
export function RestoreBackup() {
  const r = useRestoreBackup();
  const [password, setPassword] = useState("");
  // Prośba o kopię zasłaniała na telefonie „Przywróć kopię”, a tutaj i tak jest obok przycisk do jej zrobienia.
  const asking = !!r.backup;
  useEffect(() => { toast.dismiss(BACKUP_TOAST); }, [asking]);
  const { backup, opts, busy, broken, askSaved, syncAsk, progress, abort } = r;
  const sections = backup ? restoreSections(backup) : [];

  return (
    <>
      <Input type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)}
        aria-label="Hasło lub kod awaryjny do zaszyfrowanej kopii" placeholder="Hasło lub kod awaryjny (kopia szyfrowana)" data-testid="restore-password" />
      <Button onClick={() => void r.pick(password).finally(() => setPassword(""))} variant="outline" className="w-full gap-2">
        <Database className="size-4" /> Przywróć z pliku kopii
      </Button>
      <AlertDialog open={!!backup} onOpenChange={(o) => { if (!o) r.dismiss(); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Przywrócić tę kopię?</AlertDialogTitle>
            <AlertDialogDescription>
              {backup && <span data-testid="restore-preview">
                Z {dateTimeFull(backup.exportedAt)}{backup.appVersion ? ` (wersja aplikacji ${backup.appVersion})` : ""}: {describeBackupPreview(backupPreview(backup))}.{" "}
              </span>}
              {backup && (() => {
                const { replaced, merged } = restoreScope(backup as never, opts);
                return <>
                  <span data-testid="restore-replaced">Zastąpione zawartością pliku: {replaced.join(", ")}.</span>
                  {merged.length > 0 && <span data-testid="restore-merged"> Uzupełnione o brakujące: {merged.join(", ")}.</span>}
                  {" "}Obecne dane zapiszę najpierw jako kopię sprzed przywrócenia.
                </>;
              })()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            {backup && describeBackupSkipped(backup.skipped) && (
              <p className="text-sm text-warning-ink" data-testid="restore-skipped">{describeBackupSkipped(backup.skipped)}</p>
            )}
            {backup && describeBackupIssues(backupIssues(backup)).map((line) => (
              <p key={line} className="text-sm text-warning-ink" data-testid="restore-issues">{line}</p>
            ))}
            {backup && describePrivatePlan(privatePlan(backup)).map((line) => (
              <p key={line} className="text-sm text-foreground" data-testid="restore-private">{line}</p>
            ))}
            {sections.map((sec) => (
              <label key={sec.key} className="flex items-center gap-2 text-sm text-foreground">
                <Checkbox
                  checked={sec.present && opts[sec.key]}
                  disabled={!sec.present}
                  onCheckedChange={(v) => r.setSection(sec.key, !!v)}
                />
                <span className={sec.present ? "" : "text-muted-foreground"}>
                  {sec.label}{!sec.present && " — brak w tym pliku"}
                </span>
              </label>
            ))}
          </div>
          {backup && opts.study && backup.study !== undefined && (
            <p className="text-sm text-warning-ink" data-testid="restore-study-warning">
              Praca i dziennik z budowy z tego pliku zastąpią też dane na sparowanych urządzeniach, nie tylko tutaj.
            </p>
          )}
          {backup && opts.study && (
            <p className="ui-hint" data-testid="restore-money-note">
              Rozliczenia, wpłaty, zlecenia, punkty na budowach, zestawy i materiał w aucie są <strong>scalane</strong>: to, co już masz na tym telefonie, zostaje,
              a kopia dokłada tylko brakujące wartości. Stare stawki i wpłaty z kopii nie nadpiszą nowszych.
            </p>
          )}
          {busy && progress && progress.total > 0 && (
            <div role="status" className="space-y-1 text-sm" data-testid="restore-progress">
              <p>Przywracanie notatek: {progress.done} z {progress.total}</p>
              <progress className="h-1.5 w-full" max={progress.total} value={progress.done} aria-label="Postęp przywracania" />
            </div>
          )}
          <AlertDialogFooter>
            {busy && abort ? (
              <Button type="button" variant="outline" onClick={() => abort.abort()}>Przerwij</Button>
            ) : (
              <AlertDialogCancel disabled={busy}>Anuluj</AlertDialogCancel>
            )}
            <AlertDialogAction className={buttonVariants({ variant: "destructive" })} disabled={busy} onClick={(e) => { e.preventDefault(); void r.restore(); }}>Przywróć kopię</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={syncAsk !== null} onOpenChange={(o) => { if (!o) r.dismissSync(); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Zmiana obejmie wszystkie sparowane urządzenia</AlertDialogTitle>
            <AlertDialogDescription>
              To urządzenie jest w grupie synchronizacji. Zastąpione dane zmienią się też na pozostałych urządzeniach,
              a to, co ktoś dopisał tam po zrobieniu tej kopii, zniknie wszędzie.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anuluj</AlertDialogCancel>
            <AlertDialogAction className={buttonVariants({ variant: "destructive" })} onClick={r.confirmSync}>Przywróć na wszystkich</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={askSaved !== null} onOpenChange={(o) => { if (!o) r.dismissSaved(); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Czy plik się zapisał?</AlertDialogTitle>
            <AlertDialogDescription>
              Ta przeglądarka nie ma miejsca na kopię wewnątrz aplikacji, więc obecne dane poszły do pliku
              „notki-przed-przywroceniem-…”. Sprawdź w Pobranych, czy jest — to jedyna droga powrotu.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Nie, wstrzymaj</AlertDialogCancel>
            <AlertDialogAction className={buttonVariants({ variant: "destructive" })} onClick={r.confirmSaved}>Tak, przywróć</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={broken !== null} onOpenChange={(o) => { if (!o) r.dismissBroken(); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Część kopii jest uszkodzona</AlertDialogTitle>
            <AlertDialogDescription>
              Nie da się odczytać: {broken?.join(", ")}. Nic jeszcze nie zostało zmienione. Możesz przywrócić kopię bez tych części
              — dane z nich zostaną takie, jak są teraz.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anuluj</AlertDialogCancel>
            <AlertDialogAction className={buttonVariants({ variant: "destructive" })} onClick={r.restoreWithoutBroken}>Przywróć bez nich</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}


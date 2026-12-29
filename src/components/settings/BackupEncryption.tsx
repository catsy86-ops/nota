import { useCallback, useEffect, useId, useState } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MissingHint } from "@/components/ui/missing-hint";
import { ResponsiveDialogContent, ResponsiveDialogFooter } from "@/components/ui/responsive-dialog";
import { NewPasswordFields, RecoveryCodeStep } from "@/components/vault/passwordSteps";
import { backupSealFlag, clearBackupKey, createBackupKey, readBackupKey, saveBackupKey, type BackupKey } from "@/lib/backup/backupKey";
import { toastWithUndo } from "@/lib/undoToast";
import { cn } from "@/lib/utils";
import { MIN_PASSWORD_LENGTH, passwordStrength } from "@/lib/vault";
import { Section } from "./SettingsShared";

/** `broken`: szyfrowanie włączone, a klucza nie ma — kopie się nie robią, dopóki nie ustawi się hasła od nowa. */
type SealState = "off" | "on" | "broken";

export function useBackupSeal() {
  const [state, setState] = useState<SealState>(() => (backupSealFlag() ? "on" : "off"));
  const refresh = useCallback(() => readBackupKey().then((k) => setState(k ? "on" : "off"), () => setState("broken")), []);
  useEffect(() => { void refresh(); }, [refresh]);
  return { state, refresh };
}

const RECOVERY = {
  intro: "Ten kod otworzy kopie, gdy zapomnisz hasła. Widzisz go tylko teraz. Zapisz go poza urządzeniem (wydruk, menedżer haseł). Szyfrowanie włączy się dopiero po naciśnięciu „Włącz szyfrowanie”.",
  file: "Kod awaryjny kopii zapasowych NOTKI\n\n{kod}\n\nWpisz go w miejscu hasła: Ustawienia → Kopia i dane → Przywracanie z kopii.\nKto zna ten kod, może odczytać Twoje kopie. Trzymaj go osobno od nich.\n",
  fileName: "notki-kod-awaryjny-kopii.txt",
  print: {
    title: "Kod awaryjny kopii zapasowych NOTKI",
    lines: [
      "Kod otwiera zaszyfrowane kopie, gdy zapomnisz hasła. Wpisz go w miejscu hasła: Ustawienia → Kopia i dane → Przywracanie z kopii.",
      "Kto zna ten kod, może odczytać Twoje kopie. Trzymaj kartkę osobno od nich.",
      "Po zmianie hasła nowe kopie mają nowy kod. Ten zachowaj, dopóki masz starsze kopie.",
    ],
  },
};

/** „Szyfrowanie kopii” (krok 30): jedno hasło dla wszystkich pełnych kopii z tego urządzenia, także automatycznych. */
export function BackupEncryption({ seal, onEnabled }: { seal: ReturnType<typeof useBackupSeal>; onEnabled: () => void }) {
  const [open, setOpen] = useState(false);
  const { state, refresh } = seal;

  async function turnOff() {
    try {
      const before = await readBackupKey().catch(() => null);
      await clearBackupKey();
      await refresh();
      const message = "Szyfrowanie kopii wyłączone";
      const description = "Następne kopie przeczyta każdy, kto ma plik.";
      if (before) toastWithUndo(message, async () => { await saveBackupKey(before); await refresh(); }, { description });
      else toast(message, { description });
    } catch {
      toast.error("Nie udało się wyłączyć szyfrowania");
    }
  }

  return (
    <Section title="Szyfrowanie kopii">
      <div className={cn(cardVariant("inset"), "space-y-2 p-3 text-xs")} data-testid="backup-seal">
        <div className="flex items-start gap-2">
          {state === "on" ? <ShieldCheck className="size-4 shrink-0 text-success-ink" /> : <ShieldAlert className={cn("size-4 shrink-0", state === "broken" ? "text-warning-ink" : "text-muted-foreground")} />}
          <p className="text-foreground" role={state === "broken" ? "alert" : undefined}>
            {state === "on" ? "Włączone. Każdą pełną kopię z tego urządzenia, także automatyczną, otworzy tylko hasło albo kod awaryjny."
              : state === "broken" ? "Szyfrowanie jest włączone, ale na tym urządzeniu brakuje klucza, więc kopie się nie robią. Ustaw hasło od nowa. Starsze kopie nadal otworzy poprzednie hasło."
              : "Wyłączone. Każdy, kto ma plik kopii, może go przeczytać. Ustaw hasło raz, a kopie, także automatyczne, będą zaszyfrowane bez pytania."}
          </p>
        </div>
        <p className="text-muted-foreground">
          Dotyczy tylko tego urządzenia. Bez hasła zostają kopie dzienne wewnątrz aplikacji, „Kopia zdjęć i plików” oraz kopie robione przed przywróceniem i po awarii.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" className="coarse:min-h-11" onClick={() => setOpen(true)}>
            {state === "on" ? "Zmień hasło kopii" : state === "broken" ? "Ustaw hasło od nowa" : "Ustaw hasło kopii"}
          </Button>
          {state !== "off" && <Button size="sm" variant="ghost" className="coarse:min-h-11" onClick={() => void turnOff()}>Wyłącz szyfrowanie</Button>}
        </div>
      </div>
      {open && (
        <SetupDialog changing={state === "on"} onClose={() => setOpen(false)}
          onSaved={() => { setOpen(false); onEnabled(); void refresh(); }} />
      )}
    </Section>
  );
}

function SetupDialog({ changing, onClose, onSaved }: { changing: boolean; onClose: () => void; onSaved: () => void }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ backupKey: BackupKey; recoveryCode: string } | null>(null);
  const hintId = useId();
  const ok = passwordStrength(password).ok;
  const canSubmit = ok && password === confirm && !busy;
  const missing = busy || canSubmit ? null : !ok ? `Hasło: co najmniej ${MIN_PASSWORD_LENGTH} znaków i nie oczywiste.` : "Powtórz to samo hasło.";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      setCreated(await createBackupKey(password));
      setPassword("");
      setConfirm("");
    } catch {
      setError("Nie udało się przygotować szyfrowania na tym urządzeniu. Spróbuj jeszcze raz.");
    } finally {
      setBusy(false);
    }
  }

  async function activate() {
    if (!created) return;
    try {
      await saveBackupKey(created.backupKey);
      toast.success(changing ? "Hasło kopii zmienione" : "Szyfrowanie kopii włączone", {
        description: changing ? "Starsze kopie nadal otworzy poprzednie hasło." : "Zrób teraz pierwszą zaszyfrowaną kopię. Pliki zapisane wcześniej zostają bez hasła.",
        duration: 12000,
      });
      onSaved();
    } catch {
      toast.error("Nie udało się zapisać klucza", { description: "Szyfrowanie nie zostało zmienione." });
    }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <ResponsiveDialogContent className="sm:max-w-md"
        // Kod awaryjny widać raz — dotknięcie obok okna nie może go zamknąć.
        onInteractOutside={(e) => { if (created) e.preventDefault(); }}
        onEscapeKeyDown={(e) => { if (created) e.preventDefault(); }}>
        <DialogHeader>
          <DialogTitle>{created ? "Zapisz kod awaryjny kopii" : changing ? "Zmień hasło kopii" : "Ustaw hasło kopii"}</DialogTitle>
          <DialogDescription className="sr-only">Szyfrowanie pełnych kopii z tego urządzenia</DialogDescription>
        </DialogHeader>
        {created ? (
          <RecoveryCodeStep code={created.recoveryCode} texts={RECOVERY} closeLabel="Włącz szyfrowanie" onClose={() => void activate()} />
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Hasło wpiszesz przy przywracaniu kopii, np. na nowym telefonie. Aplikacja go nie przechowuje i nie odzyska. W następnym kroku dostaniesz kod awaryjny.
            </p>
            <NewPasswordFields label="Hasło kopii" confirmLabel="Powtórz hasło" autoFocus password={password} setPassword={setPassword} confirm={confirm} setConfirm={setConfirm} />
            {error && <p role="alert" className="text-xs text-destructive-ink">{error}</p>}
            <MissingHint id={hintId} missing={missing} />
            <ResponsiveDialogFooter>
              <Button type="button" variant="ghost" onClick={onClose}>Anuluj</Button>
              <Button type="submit" disabled={!canSubmit} aria-describedby={hintId}>{busy ? "Przygotowuję…" : "Dalej"}</Button>
            </ResponsiveDialogFooter>
          </form>
        )}
      </ResponsiveDialogContent>
    </Dialog>
  );
}

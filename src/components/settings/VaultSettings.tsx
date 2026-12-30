import { dateLocal } from "@/lib/dateFormat";
import { Segmented } from "@/components/ui/segmented";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { privateNotes } from "@/lib/privateNotes";
import { passkeyApiAvailable, platformAuthenticatorAvailable, PasskeyError } from "@/lib/passkey";
import { VaultError } from "@/lib/vault";
import { Fingerprint, KeyRound, Lock, ShieldCheck } from "lucide-react";
import { useVault } from "@/hooks/usePrivateNotes";
import { AUTOLOCK_CHOICES, HIDDEN_LOCK_CHOICES, lockEverywhere, setAutoLockMinutes, setHiddenLockMinutes, useAutoLockMinutes, useHiddenLockMinutes } from "@/lib/vaultAutoLock";
import { vaultUi } from "@/lib/vaultUi";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { setRecoveryNudgeOff, useRecoveryCheck } from "@/lib/vaultRecoveryCheck";
import { Section } from "./SettingsShared";
import { VaultRepair } from "./VaultRepair";
import { APP_NAME } from "@/lib/appName";
import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { pluralPl } from "@/lib/plural";

const HIDDEN_LABEL = (m: number) => (m === 0 ? "Nie blokuj" : m === 1 ? "Po 1 minucie" : `Po ${m} minutach`);
const SHORT_LABEL = (m: number, never: string) => (m === 0 ? never : `${m} min`);
const CHOICE_LABEL = (m: number) => (m === 0 ? "Nigdy (do zamknięcia karty)" : m === 1 ? "Po 1 minucie" : `Po ${m} minutach`);

const STATUS = {
  none: "Skarbiec nie jest jeszcze ustawiony. Pojawi się przy pierwszym zablokowaniu notatki.",
  corrupt: "Metadane skarbca w dokumencie są uszkodzone. Nie założę nowego skarbca, żeby nie nadpisać starego i nie stracić notatek prywatnych. Napraw go poniżej, zsynchronizuj urządzenie, na którym skarbiec działa, albo przywróć pełną kopię.",
  newer: "Skarbiec zapisała nowsza wersja aplikacji. Zaktualizuj aplikację na tym urządzeniu, a notatki prywatne wrócą.",
  locked: "Skarbiec jest zablokowany — prywatne notatki pokazują się jako kłódki.",
  locking: "Blokuję skarbiec…",
  unlocked: "Skarbiec jest odblokowany w tej karcie.",
} as const;

/** Ustawienia prywatnych (zablokowanych) notatek + uczciwy opis tego, co chroni, a czego nie. */
export function VaultSettings() {
  const vault = useVault();
  const minutes = useAutoLockMinutes();
  const hiddenMinutes = useHiddenLockMinutes();
  const has = vault.phase !== "none";
  // SK2: `corrupt` ze stanu sesji obejmuje też nagłówek z nowszej wersji, którego nie wolno naprawiać.
  const newer = vault.corrupt && privateNotes.headerState() === "newer";

  return (
    <Section title="Prywatne notatki">
      <div className={cn(cardVariant("inset"), "px-4 py-3 space-y-3")}>
        <p role="status" className="ui-hint flex items-start gap-2" data-testid="vault-status">
          <ShieldCheck className="size-4 shrink-0 text-primary-ink" aria-hidden />
          <span>{newer ? STATUS.newer : vault.corrupt ? STATUS.corrupt : STATUS[vault.phase]}</span>
        </p>
        {vault.corrupt && !newer && <VaultRepair />}

        {has && <VaultState />}
        {has && <PasskeyEnroll />}
        <div className="flex flex-wrap gap-2">
          {vault.phase === "none" && !vault.corrupt && (
            <Button type="button" size="sm" variant="outline" onClick={() => vaultUi.open("setup")}>
              <KeyRound className="size-3.5 mr-1.5" />Ustaw hasło skarbca
            </Button>
          )}
          {vault.phase === "locked" && (
            <Button type="button" size="sm" variant="outline" onClick={() => vaultUi.open("unlock")}>
              <KeyRound className="size-3.5 mr-1.5" />Odblokuj
            </Button>
          )}
          {vault.phase === "unlocked" && (
            <Button type="button" size="sm" variant="outline" onClick={() => void lockEverywhere(privateNotes)}>
              <Lock className="size-3.5 mr-1.5" />Zablokuj teraz
            </Button>
          )}
          {has && (
            <Button type="button" size="sm" variant="ghost" onClick={() => vaultUi.open("change")}>Zmień hasło</Button>
          )}
        </div>

        {/* U5.3: 5 i 4 wybory — przełączniki z krótkimi nazwami zamiast list rozwijanych. */}
        <div className="space-y-1.5">
          <p className="text-sm font-semibold" aria-hidden>Blokuj automatycznie <span className="font-normal text-muted-foreground">(na tym urządzeniu)</span></p>
          <Segmented label="Blokuj automatycznie" value={String(minutes)} onChange={(v) => setAutoLockMinutes(Number(v))}
            options={AUTOLOCK_CHOICES.map((m) => ({ value: String(m), label: SHORT_LABEL(m, "Nigdy") }))} />
          <p className="text-2xs text-muted-foreground">{CHOICE_LABEL(minutes)}.</p>
        </div>
        <div className="space-y-1.5">
          <p className="text-sm font-semibold" aria-hidden>Blokuj po schowaniu karty <span className="font-normal text-muted-foreground">(na tym urządzeniu)</span></p>
          <Segmented label="Blokuj po schowaniu karty" value={String(hiddenMinutes)} onChange={(v) => setHiddenLockMinutes(Number(v))}
            options={HIDDEN_LOCK_CHOICES.map((m) => ({ value: String(m), label: SHORT_LABEL(m, "Nie") }))} />
          <p className="text-2xs text-muted-foreground">{HIDDEN_LABEL(hiddenMinutes)}.</p>
        </div>
        <p className="ui-hint">Skarbiec blokuje się też, gdy karta jest ukryta dłużej niż wybrany czas.</p>
      </div>

      <details className={cn(cardVariant("inset"), "disclosure px-4 py-3 text-xs leading-relaxed text-muted-foreground")} data-testid="vault-howto">
        <summary className="cursor-pointer text-sm font-semibold text-foreground">Jak to działa i czego nie robi</summary>
        <div className="mt-2 space-y-2">
          <p>
            <strong className="text-foreground">Co robi.</strong> Tytuł, tekst, lista zadań i etykiety zablokowanej notatki są szyfrowane
            w tej przeglądarce (AES-256-GCM, klucz z hasła przez PBKDF2, 600 000 iteracji). Klucz żyje tylko w pamięci karty i znika po
            zablokowaniu. W bazie, w kopiach zapasowych i w synchronizacji są wyłącznie szyfrogramy. Zablokowane notatki nie biorą udziału
            w zwykłym wyszukiwaniu, grafie powiązań, przeglądzie tygodnia, eksporcie do Markdown/HTML ani w palecie poleceń — także po
            odblokowaniu. Ich treść przeszukuje tylko pole w widoku „Prywatne”, widoczne przy odblokowanym skarbcu. Zapytanie i wyniki
            są wyłącznie w pamięci karty i znikają po zablokowaniu.
          </p>
          <p>
            <strong className="text-foreground">Czego nie robi.</strong>
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Nie chroni przed osobą, która ma dostęp do odblokowanej sesji (otwarta karta, odblokowany komputer).</li>
            <li>Nie chroni przed złośliwym rozszerzeniem, keyloggerem, luką XSS ani zrzutem pamięci — hasło i treść są wtedy jawne w pamięci.</li>
            <li>Zostają jawne: kolor, przypięcie, folder, daty utworzenia i zmiany, termin przypomnienia (bez tekstu), sam fakt istnienia notatki i jej przybliżony rozmiar.</li>
            <li>Słabe hasło da się złamać offline, jeśli ktoś zdobędzie kopię zapasową albo dokument synchronizacji (sól i opakowany klucz są w nich zapisane).</li>
            <li>Zapomnianego hasła nie da się odzyskać; pomaga tylko kod awaryjny, jeśli go zapisano.</li>
            <li>Nie usuwa wcześniejszych jawnych kopii: starsze kopie, inne urządzenia i pliki synchronizacji sprzed zablokowania mogą zawierać tekst.</li>
            <li>Notatka z obrazami lub załącznikami nie może być zablokowana — pliki nie są szyfrowane.</li>
            <li>Zablokowana notatka to jeden blok bez współdzielonej edycji: przy zmianach na dwóch urządzeniach naraz wygra ostatni zapis.</li>
            <li>Limit prób hasła działa tylko po stronie tej przeglądarki i nie zatrzyma kogoś, kto ma kopię danych.</li>
          </ul>
        </div>
      </details>
    </Section>
  );
}

/**
 * 2.5 Karta stanu skarbca: kod awaryjny (jest / brak, kiedy sprawdzony — 2.4), liczba notatek prywatnych
 * i nieodszyfrowywalnych (z podpowiedzią 1.2), przypomnienie o kodzie co 90 dni.
 */
function VaultState() {
  const vault = useVault();
  const check = useRecoveryCheck();
  const hasRecovery = privateNotes.hasRecovery();
  const { locked, undecryptable } = privateNotes.stats();
  const passkeys = privateNotes.passkeyCount();
  const unlocked = vault.phase === "unlocked";
  // Przegląd K6.2, L-5: odśmiecanie plików skarbca czeka, dopóki któraś notatka jest nieczytelna.
  const waiting = unlocked ? privateNotes.vaultFilesWaiting() : null;
  const checked = check.checkedAt ? dateLocal(new Date(check.checkedAt)) : "nigdy";
  return (
    <div className="space-y-2" data-testid="vault-state">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-muted-foreground">Kod awaryjny</dt>
        <dd>{hasRecovery ? `jest · sprawdzony: ${checked}` : "brak — wygenerujesz go przy zmianie hasła"}</dd>
        {passkeys > 0 && (
          <>
            <dt className="text-muted-foreground">Biometria</dt>
            <dd>{passkeys} {pluralPl(passkeys, ["klucz dostępu", "klucze dostępu", "kluczy dostępu"])}{!unlocked && <span className="text-muted-foreground"> · usuniesz po odblokowaniu</span>}</dd>
          </>
        )}
        <dt className="text-muted-foreground">Notatki prywatne</dt>
        <dd>{locked}{locked > 0 && <span className="text-muted-foreground"> · w wyszukiwarce: <code className="font-mono text-xs">ma:prywatne</code></span>}</dd>
        {unlocked && undecryptable > 0 && (
          <>
            <dt className="text-destructive-ink">Nie do odszyfrowania</dt>
            <dd className="text-destructive-ink">{undecryptable} — na kaflu „Pobierz szyfrogram”</dd>
          </>
        )}
        {waiting && (
          <>
            <dt className="text-muted-foreground">Pliki skarbca</dt>
            <dd data-testid="vault-files-waiting">
              {waiting.files} {pluralPl(waiting.files, ["plik czeka", "pliki czekają", "plików czeka"])} na sprzątanie, bo {waiting.notes} {pluralPl(waiting.notes, ["notatka jest nieczytelna", "notatki są nieczytelne", "notatek jest nieczytelnych"])}
            </dd>
          </>
        )}
      </dl>
      {unlocked && passkeys > 0 && <PasskeyRemove />}
      {unlocked && undecryptable > 0 && <ForeignVaultRecover />}
      {hasRecovery && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {unlocked && (
            <Button type="button" size="sm" variant="outline" onClick={() => vaultUi.open("checkRecovery")}>
              <ShieldCheck className="size-3.5 mr-1.5" />Sprawdź kod awaryjny
            </Button>
          )}
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={!check.off} onCheckedChange={(v) => setRecoveryNudgeOff(v !== true)} />
            Przypominaj co 90 dni
          </label>
        </div>
      )}
    </div>
  );
}

/**
 * K4 (§3.5): na tym urządzeniu był inny skarbiec (dwa założone offline, wygrał drugi). Hasło albo kod awaryjny tamtego
 * skarbca odczytuje jego notatki — klucz bierzemy z nagłówka zapamiętanego na tym urządzeniu, nie z dokumentu.
 */
function ForeignVaultRecover() {
  const vault = useVault();
  const [offer, setOffer] = useState<{ notes: number; withRecovery: boolean } | null>(null);
  const [mode, setMode] = useState<"password" | "code">("password");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void privateNotes.foreignOffer().then((o) => { if (live) setOffer(o); });
    return () => { live = false; };
  }, [vault.version]);
  if (!offer) return null;

  async function recover(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !secret) return;
    setBusy(true);
    try {
      await privateNotes.recoverForeign(mode === "password" ? { password: secret } : { recoveryCode: secret });
    } catch (err) {
      const code = err instanceof VaultError ? err.code : null;
      toast.error(
        code === "bad-password" ? "To nie jest hasło tamtego skarbca"
          : code === "bad-recovery" ? "To nie jest kod awaryjny tamtego skarbca"
          : err instanceof Error ? err.message : "Nie udało się odzyskać notatek",
      );
    } finally {
      setSecret("");
      setBusy(false);
    }
  }

  const label = mode === "password" ? "Hasło tamtego skarbca" : "Kod awaryjny tamtego skarbca";
  return (
    <form onSubmit={recover} className="space-y-2 rounded-field bg-warning/15 px-3 py-2.5" aria-label="Odzyskanie notatek innego skarbca" data-testid="vault-foreign">
      <p className="text-sm">
        Na tym urządzeniu był inny skarbiec. Podaj jego hasło albo kod awaryjny, żeby odzyskać {offer.notes} {pluralPl(offer.notes, ["notatkę", "notatki", "notatek"])}.
      </p>
      <p className="ui-hint">
        Nie podawaj hasła, które zmieniono, bo mogło wyciec — dopóki tamten klucz jest zapamiętany (do 180 dni), to hasło znowu pozwala zmieniać te notatki. Zwykła zmiana hasła skarbca usuwa zapamiętany klucz.
      </p>
      {offer.withRecovery && (
        <Segmented label="Czym odzyskać" value={mode} onChange={(v) => { setMode(v); setSecret(""); }}
          options={[{ value: "password", label: "Hasło" }, { value: "code", label: "Kod awaryjny" }]} />
      )}
      <div className="flex gap-2">
        <Input type={mode === "password" ? "password" : "text"} value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={label} aria-label={label}
          autoComplete="off" spellCheck={false} className="coarse:h-11" />
        <Button type="submit" size="sm" variant="outline" disabled={busy || !secret} className="coarse:h-11">Odzyskaj notatki</Button>
      </div>
    </form>
  );
}

/** SK1: usunięcie odblokowania biometrią na wszystkich urządzeniach; hasło i kod awaryjny zostają. */
function PasskeyRemove() {
  const remove = () => {
    try {
      privateNotes.removePasskeys();
      toast.success("Usunięto odblokowanie biometrią");
    } catch (err) {
      toast.error("Nie usunięto biometrii", { description: err instanceof Error ? err.message : undefined });
    }
  };
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" size="sm" variant="outline"><Fingerprint className="size-3.5 mr-1.5" />Usuń biometrię</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Usunąć odblokowanie biometrią?</AlertDialogTitle>
          <AlertDialogDescription>
            Na każdym urządzeniu skarbiec otworzy tylko hasło albo kod awaryjny. Biometrię możesz dodać ponownie.
            <span className="mt-2 block">Klucz dostępu zapisany w telefonie lub przeglądarce usuń w ich ustawieniach haseł. Po kradzieży telefonu zmień też hasło skarbca.</span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Anuluj</AlertDialogCancel>
          <AlertDialogAction onClick={remove}>Usuń biometrię</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Dodanie odblokowania biometrią (V-4): hasło potwierdza, a passkey zapisuje się w skarbcu. Tylko przy wsparciu PRF. */
function PasskeyEnroll() {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [available, setAvailable] = useState(false);
  useEffect(() => { void platformAuthenticatorAvailable().then(setAvailable); }, []);
  if (!passkeyApiAvailable() || !available) return null;

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !password) return;
    setBusy(true);
    try {
      await privateNotes.addPasskey(password, APP_NAME);
      setPassword("");
      toast.success("Dodano odblokowanie biometrią");
    } catch (err) {
      const code = err instanceof PasskeyError ? err.code : err instanceof VaultError ? err.code : null;
      toast.error(
        code === "bad-password" ? "Nieprawidłowe hasło skarbca"
          : code === "prf-unsupported" ? "Ta przeglądarka lub telefon nie obsługuje odblokowania biometrią (PRF)"
          : code === "cancelled" ? "Anulowano"
          : "Nie udało się dodać odblokowania biometrią",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={add} className="space-y-2" aria-label="Odblokowanie biometrią">
      <p className="ui-hint">Odblokuj skarbiec odciskiem palca albo twarzą zamiast hasła. Hasło dalej działa.</p>
      <div className="flex gap-2">
        <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Hasło skarbca" aria-label="Hasło skarbca do dodania odblokowania" autoComplete="current-password" className="coarse:h-11" />
        <Button type="submit" size="sm" variant="outline" disabled={busy || !password} className="coarse:h-11">Dodaj biometrię</Button>
      </div>
    </form>
  );
}

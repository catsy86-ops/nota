import { decimalText, formatNumber } from "@/lib/locale";
import { dateLocal, dateTimeLong, timeHm } from "@/lib/dateFormat";
import { dayKey } from "@/lib/dayKey";
import { isDesktopShell, isNativeShell } from "@/lib/native/platform";
import { SiteStorageSettings } from "./SiteStorageSettings";
import { yjsStore } from "@/lib/yjsStore";
import { ignoreDocFormat, useDocFormatStatus } from "@/lib/docFormat";
import { StudyUsageStats } from "./StudyUsageStats";
import { Suspense, useEffect, useState } from "react";
import { lazyPart } from "@/lib/lazyOptional";
import { Download, ShieldCheck, ShieldAlert, FileCog, FileDown, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { useViewPrefs, setViewPref, VIEW_PREF_GROUPS } from "@/lib/viewPrefs";
import { describeSkippedAttachments } from "@/lib/backup/build";
import { imageStore } from "@/lib/imageStore";
import { dniPl, pluralPl } from "@/lib/plural";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { MIN_PASSWORD_LENGTH, passwordStrength } from "@/lib/vault";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { daysSinceBackup, LAST_AUTO_EXPORT_KEY } from "@/lib/backupReminder";
import { MAX_ENTRY_RAW_BYTES } from "@/lib/sync/relayLimits";
import { documentWarning, requestPersistentStorage, getStorageInfo, storageBreakdown, storageWarning, type StorageBreakdown, type StorageInfo } from "@/lib/storagePersistence";
import { isFileSystemAccessSupported, pickBackupFile, clearBackupFile, getBackupFileName, readLastFileWrite } from "@/lib/backupFileHandle";
import { toast } from "sonner";
import { AdvancedBlock, ResetSectionButton, Section } from "./SettingsShared";
import { PhotoParts } from "./PhotoParts";
import { LastImportUndo } from "./LastImportUndo";
import { canShareBackupFile, exportNow, shareNow, type SkipConfirm } from "@/lib/backup/actions";
import { UnusedFilesCleanup } from "./UnusedFilesCleanup";
import { useFeatureFlags } from "@/lib/featureFlags";
import { AboutPanel } from "@/components/AboutPanel";
import { SecurityLogPanel } from "./SecurityLogPanel";
import { ErrorLogPanel } from "./ErrorLogPanel";
import { BackupEncryption } from "./BackupEncryption";
import { useBackupSeal } from "./useBackupSeal";
import { BackupFolder } from "./BackupFolder";
import { DailySnapshotRestore } from "./DailySnapshotRestore";
import { RestoreBackup } from "./RestoreBackup";
import { listDailySnapshots, readSnapshotStatus, unpinDailySnapshot, type SnapshotEntry } from "@/lib/dailySnapshot";
import { readSnapshotLast } from "@/lib/snapshotMarks";
import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";

function formatBytes(bytes: number | null): string {
  if (bytes === null) return "?";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const oneDecimal = (n: number) => formatNumber(n, { maximumFractionDigits: 1 });
  if (bytes < 1024 ** 3) return `${oneDecimal(bytes / 1024 ** 2)} MB`;
  return `${oneDecimal(bytes / 1024 ** 3)} GB`;
}

/** "Czy przeglądarka może same wyczyścić dane" status + jednorazowa prośba o trwałość. */
function StoragePersistenceStatus() {
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [requesting, setRequesting] = useState(false);
  // U3.3: podział liczony na żądanie — czyta każdy plik z magazynu, na telefonie z setkami zdjęć to chwila.
  const [split, setSplit] = useState<(StorageBreakdown & { doc: number }) | "busy" | null>(null);

  useEffect(() => {
    getStorageInfo().then(setInfo);
  }, []);

  async function handleSplit() {
    setSplit("busy");
    try {
      const [files, fresh] = await Promise.all([imageStore.totalBytes(), getStorageInfo()]);
      setInfo(fresh);
      setSplit({ ...storageBreakdown(fresh.usageBytes ?? files.bytes, files.bytes, fresh.cachesBytes), doc: yjsStore.documentBytes() });
    } catch {
      setSplit(null);
      toast.error("Nie udało się policzyć zajętego miejsca");
    }
  }

  async function handleRequest() {
    setRequesting(true);
    const granted = await requestPersistentStorage();
    const fresh = await getStorageInfo();
    setInfo(fresh);
    setRequesting(false);
    if (granted) toast.success("Przeglądarka obiecała nie czyścić danych aplikacji automatycznie");
    else toast.error("Przeglądarka nie zgodziła się na trwałe przechowywanie. Zainstaluj aplikację i spróbuj ponownie.");
  }

  if (!info) return null;
  // APK: dane są w pamięci aplikacji, nie przeglądarki — prośba o trwały magazyn nie ma tu sensu (Fala 1, emulator).
  const desktop = isDesktopShell();
  const native = isNativeShell() || desktop;

  return (
    <Section title={desktop ? "Dane na tym komputerze" : native ? "Dane na tym telefonie" : "Trwałość danych w tej przeglądarce"}>
      <div className={cn(cardVariant("inset"), "p-3 text-xs space-y-2")}>
        <div className="flex items-center gap-2">
          {native ? (
            <ShieldCheck className="size-4 text-muted-foreground shrink-0" />
          ) : info.persisted ? (
            <ShieldCheck className="size-4 text-success-ink shrink-0" />
          ) : (
            <ShieldAlert className="size-4 text-warning-ink shrink-0" />
          )}
          <p className="text-foreground">
            {desktop
              ? "Notatki leżą w pamięci aplikacji na tym komputerze, osobno od przeglądarki. Odinstalowanie ich nie usuwa, ale awaria dysku tak — dlatego rób kopie."
              : native
              ? "Notatki leżą w pamięci aplikacji. Odinstalowanie albo „Wyczyść dane” w ustawieniach Androida usuwa je razem z nią — dlatego rób kopie."
              : info.persisted
              ? "Przeglądarka nie będzie automatycznie czyścić danych aplikacji pod presją miejsca."
              : "Przeglądarka może sama wyczyścić dane aplikacji, gdy zabraknie miejsca na dysku — to jedyna kopia notatek, jeśli nie robisz innych kopii."}
          </p>
        </div>
        <p className="text-muted-foreground">
          Zajęte: {formatBytes(info.usageBytes)} {info.quotaBytes !== null && `z ${formatBytes(info.quotaBytes)} dostępnych`}
          {split && split !== "busy" && (
            <span data-testid="storage-split">
              {" "}(zdjęcia i pliki {formatBytes(split.files)}, notatki i pozostałe dane {formatBytes(split.data)}, w tym same notatki {formatBytes(split.doc)}{split.app !== undefined && `, pliki aplikacji ${formatBytes(split.app)}`})
            </span>
          )}
        </p>
        {split === null && (
          <Button type="button" size="sm" variant="ghost" onClick={() => void handleSplit()} className="-ml-2 h-auto min-h-8 px-2 py-1 text-xs coarse:min-h-11">
            Pokaż, co zajmuje miejsce
          </Button>
        )}
        {split === "busy" && <p className="text-muted-foreground" role="status">Liczę zdjęcia i pliki…</p>}
        {split && split !== "busy" && documentWarning(split.doc, MAX_ENTRY_RAW_BYTES) && (
          <p role="alert" className="text-warning-ink">{documentWarning(split.doc, MAX_ENTRY_RAW_BYTES)}</p>
        )}
        {storageWarning(info) && (
          <p role="alert" className="text-warning-ink">{storageWarning(info)}</p>
        )}
        <DailySnapshotHealth />
        {!native && !info.persisted && (
          <Button size="sm" variant="outline" onClick={handleRequest} disabled={requesting} className="h-auto min-h-9 w-full whitespace-normal py-2 coarse:min-h-11">
            Poproś przeglądarkę o trwałe przechowywanie
          </Button>
        )}
      </div>
    </Section>
  );
}

/** Dni lokalne od chwili `at` do dziś: 0 = dziś. */
function daysAgo(at: number): number {
  const a = new Date(at);
  const b = new Date();
  return Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime() - new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime()) / 86_400_000);
}

const whenLabel = (at: number) => {
  const d = daysAgo(at);
  return d <= 0 ? "dziś" : d === 1 ? "wczoraj" : `${dniPl(d)} temu`;
};

const notesLabel = (n: number) => `${n} ${pluralPl(n, ["notatka", "notatki", "notatek"])}`;

/** Wiersz „Kopia dzienna” w karcie trwałości (Q1.4): tylko z `localStorage`, bez czytania OPFS. */
function DailySnapshotHealth() {
  const status = readSnapshotStatus();
  if (!status || status.result === "unsupported") return null;
  const today = daysAgo(status.at) === 0;
  if (today && status.result === "quota") {
    return <p role="alert" className="text-warning-ink">Kopia dzienna nie zapisana — brak miejsca. Starsze kopie dzienne zostały.</p>;
  }
  if (today && status.result === "error") {
    return <p role="alert" className="text-warning-ink">Dzisiejsza kopia dzienna nie zapisała się. Szczegóły są w raporcie diagnostycznym niżej.</p>;
  }
  const last = readSnapshotLast();
  if (!last) return null;
  const unchanged = today && status.result === "unchanged" && daysAgo(last.date) > 0;
  return (
    <p className="text-muted-foreground">
      Kopia dzienna: {whenLabel(last.date)}, {notesLabel(last.notes)}.{unchanged && " Od tamtej pory bez zmian, więc dziś nowej nie trzeba."}
    </p>
  );
}

/**
 * Kopie dzienne w OPFS (Q1.4, Z-16.1 część A): lista z datą, liczbą notatek, rozmiarem i stanem pliku.
 * Bez OPFS (tryb prywatny, stara przeglądarka) sekcji nie ma. Przywracanie — część B.
 */
function DailySnapshots() {
  const [list, setList] = useState<SnapshotEntry[] | null | undefined>(undefined);
  const [restoreFrom, setRestoreFrom] = useState<SnapshotEntry | null>(null);
  const load = () => { listDailySnapshots().then(setList, () => setList(null)); };
  useEffect(load, []);
  if (!list) return null;

  async function unpin() {
    let ok = false;
    try { ok = await unpinDailySnapshot(); } catch { /* jak niżej */ }
    load();
    if (ok) toast.success("Odpięto — ta kopia zniknie, gdy wypadnie z 7 ostatnich dni");
    else toast.error("Nie udało się odpiąć kopii dziennej. Spróbuj jeszcze raz.");
  }

  return (
    <Section title="Kopie dzienne na tym urządzeniu">
      <p className="ui-hint mb-2">
        Raz dziennie aplikacja zapisuje stan wszystkich danych poza główną bazą przeglądarki. Zostaje 7 ostatnich dni ze zmianami. Bez zdjęć, załączników i historii wersji. „Wyczyść dane witryny” usuwa też te kopie, więc nie zastępują kopii do pliku.
      </p>
      {list.length === 0 ? (
        <p className="ui-hint">Pierwsza kopia dzienna powstanie pół minuty po otwarciu aplikacji.</p>
      ) : (
        <ul className={cn(cardVariant("inset"), "divide-y divide-border/60 text-xs")} aria-label="Kopie dzienne">
          {list.map((e) => (
            <li key={e.ref} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
              <span className="font-medium text-foreground tabular-nums">{dateLocal(new Date(e.createdAt))}</span>
              {e.kind === "before" && <span className="text-muted-foreground">sprzed przywrócenia, {timeHm(new Date(e.createdAt))}</span>}
              <span className="text-muted-foreground tabular-nums">
                {e.notes !== null && `${notesLabel(e.notes)} · `}{formatBytes(e.bytes)}
              </span>
              {e.state === "broken" && <span className="text-warning-ink">uszkodzona</span>}
              {e.state === "newer" && <span className="text-warning-ink">zapisana przez nowszą wersję aplikacji</span>}
              {e.state === "ok" && (
                <Button type="button" size="sm" variant="outline" className={e.pinned ? "" : "ml-auto"} onClick={() => setRestoreFrom(e)}
                  aria-label={`Przywróć notatki z kopii ${e.kind === "before" ? "sprzed przywrócenia, " : "z "}${dateLocal(new Date(e.createdAt))}`}>
                  Przywróć…
                </Button>
              )}
              {e.pinned && (
                <span className="ml-auto flex items-center gap-2">
                  <span className="text-foreground">przypięta</span>
                  <Button type="button" size="sm" variant="outline" onClick={unpin}>Odepnij</Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {restoreFrom && (
        <DailySnapshotRestore snapshotRef={restoreFrom.ref} createdAt={restoreFrom.createdAt} open onOpenChange={(o) => { if (!o) setRestoreFrom(null); }} />
      )}
      {list.some((e) => e.pinned) && (
        <p className="ui-hint mt-1.5">Przypięta kopia jest sprzed dnia, w którym ubyło ponad połowę notatek. Nie znika z 7 ostatnimi dniami, dopóki jej nie odepniesz.</p>
      )}
    </Section>
  );
}

/**
 * Desktop Chrome/Edge only: remember one file on disk that every future
 * backup overwrites, instead of a fresh download landing in Pobrane each
 * time (auto-backup every N days adds up to dozens of files over a year).
 */
function BackupFileTarget() {
  const [fileName, setFileName] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    getBackupFileName().then((name) => { setFileName(name); setLoaded(true); });
  }, []);

  if (!isFileSystemAccessSupported()) return null;

  async function handlePick() {
    const ok = await pickBackupFile(`notki-kopia-${dayKey()}.json`);
    if (ok) {
      setFileName(await getBackupFileName());
      toast.success("Kopie będą teraz nadpisywać ten plik zamiast pobierać nowe");
    }
  }

  async function handleForget() {
    await clearBackupFile();
    setFileName(null);
    toast("Kopia wróci do pobierania nowego pliku za każdym razem");
  }

  if (!loaded) return null;

  return (
    <Section title="Miejsce zapisu kopii">
      <div className={cn(cardVariant("inset"), "p-3 text-xs space-y-2")}>
        <div className="flex items-center gap-2">
          <FileCog className="size-4 text-muted-foreground shrink-0" />
          <p className="text-foreground">
            {fileName
              ? <>Kopie nadpisują <span className="font-semibold">{fileName}</span> zamiast pobierać nowy plik. Kopia zapisuje się tam sama raz dziennie — przy otwarciu albo schowaniu aplikacji. Każdy zapis zastępuje poprzedni; starsze stany są w kopiach dziennych wyżej.</>
              : "Domyślnie każda kopia to nowy plik w Pobranych. Możesz zamiast tego wskazać jeden plik, który będzie nadpisywany — wtedy każda kolejna kopia, także automatyczna, zastąpi poprzednią, a starsze przepadną."}
          </p>
        </div>
        {fileName && <LastFileWrite />}
        {fileName ? (
          <Button size="sm" variant="outline" onClick={handleForget} className="w-full">Wróć do pobierania nowego pliku</Button>
        ) : (
          <Button size="sm" variant="outline" onClick={handlePick} className="w-full">Wybierz jeden plik do nadpisywania</Button>
        )}
      </div>
    </Section>
  );
}

/** QL-2: kiedy i ile ostatnio zapisano do wybranego pliku. */
function LastFileWrite() {
  const last = readLastFileWrite();
  if (!last) return <p className="ui-meta" data-testid="backup-file-last">Jeszcze nic tu nie zapisano.</p>;
  const when = dateTimeLong(new Date(last.at));
  const size = last.bytes >= 1024 * 1024 ? `${decimalText((last.bytes / 1024 / 1024).toFixed(1))} MB` : `${Math.max(1, Math.round(last.bytes / 1024))} KB`;
  return <p className="ui-meta tabular-nums" data-testid="backup-file-last">Ostatni zapis: {when} · {size}</p>;
}

function handleAutoExportChange(v: number) {
  setViewPref("autoExportDays", v);
  if (v === 0) {
    try { localStorage.removeItem(LAST_AUTO_EXPORT_KEY); } catch { /* ignore */ }
  }
}

async function handleDownloadReport() {
  try {
    const { downloadDiagReport } = await import("@/lib/diagnosticsReport");
    await downloadDiagReport();
  } catch {
    toast.error("Nie udało się przygotować raportu");
  }
}

// Faza 7: karta folderu z całą logiką synchronizacji ładuje się dopiero przy włączonej fladze.
const FolderSyncSettings = lazyPart(() => import("./FolderSyncSettings").then((m) => ({ default: m.FolderSyncSettings })));

/**
 * „Kopia i dane” (4.5): na górze zrobienie i przywrócenie kopii, dalej kopie dzienne i trwałość danych; automat, zawartość
 * kopii, sprzątanie plików i diagnostyka w zwiniętym bloku.
 */
export function BackupSettings() {
  const prefs = useViewPrefs();
  const folderSyncOn = useFeatureFlags().diskFolder;
  const [backupPassword, setBackupPassword] = useState("");
  const [encryptBackup, setEncryptBackup] = useState(false);
  const pwStrength = passwordStrength(backupPassword);
  /** Krok 30: przy włączonym szyfrowaniu wszystkich kopii jednorazowe hasło nie jest potrzebne. */
  const seal = useBackupSeal();
  const oneOff = seal.state === "off" && encryptBackup;
  const sealWith = oneOff ? backupPassword : undefined;
  const sealBlocked = oneOff && !pwStrength.ok;
  /** „Pobierz”/„Wyślij” z hasłem z pola; hasło znika ze stanu po udanym zapisie, a przy anulowaniu albo błędzie zostaje do ponowienia. */
  const runSealed = (action: typeof exportNow) => void action(askSkip, sealWith).then((done) => { if (done) setBackupPassword(""); });
  const [advanced, setAdvanced] = useState(false);
  const lastCopy = daysSinceBackup();
  const [skipPrompt, setSkipPrompt] = useState<{ text: string; resolve: (ok: boolean) => void } | null>(null);
  const askSkip: SkipConfirm = (report) => new Promise<boolean>((resolve) => {
    setSkipPrompt({ text: describeSkippedAttachments(report) ?? "", resolve: (ok) => { setSkipPrompt(null); resolve(ok); } });
  });

  return (
    <div className="space-y-4">
      <DocFormatOverride />
      <Section title="Kopia zapasowa">
        <p className="ui-hint">
          {lastCopy === null ? "Nie ma jeszcze kopii." : `Ostatnia kopia: ${lastCopy === 0 ? "dziś" : `${dniPl(lastCopy)} temu`}.`}
        </p>
        <Button onClick={() => runSealed(exportNow)} disabled={sealBlocked} className="w-full gap-2">
          <Download className="size-4" /> Pobierz pełną kopię teraz
        </Button>
        {canShareBackupFile() && (
          <Button variant="outline" onClick={() => runSealed(shareNow)} disabled={sealBlocked} className="w-full gap-2">
            <Share2 className="size-4" /> Wyślij kopię
          </Button>
        )}
        {seal.state === "off" && <label className="flex items-start gap-2.5 text-sm">
          <Checkbox className="mt-0.5" checked={encryptBackup} onCheckedChange={(v) => { setEncryptBackup(!!v); if (!v) setBackupPassword(""); }} data-testid="backup-encrypt" />
          <span>
            Zaszyfruj tę kopię hasłem
            <span className="block text-xs text-muted-foreground">Dotyczy „Pobierz” i „Wyślij” (min. {MIN_PASSWORD_LENGTH} znaków). Hasła nie da się odzyskać, a bez niego kopii nie wczytasz. Taka kopia nie trafia do zapamiętanego pliku.</span>
          </span>
        </label>}
        {seal.state === "off" && encryptBackup && (
          <div className="space-y-1">
            <Input type="password" autoComplete="new-password" value={backupPassword} onChange={(e) => setBackupPassword(e.target.value)} aria-label="Hasło do kopii" placeholder="Hasło do kopii" data-testid="backup-password" />
            {backupPassword && <p className="ui-hint" role="status">{pwStrength.label}</p>}
          </div>
        )}
      </Section>
      <AlertDialog open={!!skipPrompt} onOpenChange={(o) => { if (!o) skipPrompt?.resolve(false); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Kopia będzie niepełna</AlertDialogTitle>
            <AlertDialogDescription>
              {skipPrompt?.text} Pominięte pliki zapiszesz osobno w „Kopia zdjęć i plików”. Zapisać kopię mimo to?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => skipPrompt?.resolve(false)}>Anuluj</AlertDialogCancel>
            <AlertDialogAction onClick={() => skipPrompt?.resolve(true)}>Zapisz mimo to</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <BackupEncryption seal={seal} onEnabled={() => { setEncryptBackup(false); setBackupPassword(""); }} />
      {isNativeShell() && <BackupFolder sealed={seal.state === "on"} lastWrite={() => <LastFileWrite />} />}
      <Section title="Przywracanie z kopii">
        <RestoreBackup />
      </Section>
      <PhotoParts />
      <LastImportUndo />
      <DailySnapshots />
      <StoragePersistenceStatus />
      {folderSyncOn && <Suspense fallback={null}><FolderSyncSettings /></Suspense>}

      <AdvancedBlock id="kopia-zaawansowane-tresc" contents="kopia automatyczna, przypomnienie, co jest w kopii, miejsce na pliki, diagnostyka" open={advanced} onOpenChange={setAdvanced}>
        <BackupFileTarget />
        <Section title={`Kopia automatyczna ${prefs.autoExportDays === 0 ? "(wyłączona)" : `co ${dniPl(prefs.autoExportDays)}`}`}>
          <Slider
            value={[prefs.autoExportDays]}
            min={0} max={30} step={1}
            aria-label="Kopia automatyczna: co ile dni"
            onValueChange={([v]) => handleAutoExportChange(v)}
          />
          <p className="ui-hint mt-1.5">
            {isNativeShell() ? "Z folderem wybranym w „Kopia w folderze telefonu”" : "Z plikiem wybranym w „Miejsce zapisu kopii”"} kopia zapisuje się sama raz dziennie. Bez niego po tym czasie pojawi się przycisk „Pobierz”. Pozycja „wyłączona” wyłącza też ten codzienny zapis.
          </p>
        </Section>

        <Section title={`Przypomnienie ${prefs.backupReminderDays === 0 ? "(wyłączone)" : `co ${dniPl(prefs.backupReminderDays)}`}`}>
          <Slider
            value={[prefs.backupReminderDays]}
            min={0} max={60} step={1}
            aria-label="Przypomnienie o kopii: co ile dni"
            onValueChange={([v]) => setViewPref("backupReminderDays", v)}
          />
          <p className="ui-hint mt-1.5">
            Po tylu dniach bez kopii aplikacja o niej przypomni.
          </p>
        </Section>

        <Section title="Co jest w kopii">
          <label className="flex items-start gap-2.5 text-sm">
            <Checkbox
              className="mt-0.5"
              checked={prefs.backupPlanImages}
              onCheckedChange={(v) => setViewPref("backupPlanImages", !!v)}
            />
            <span>
              Obrazy planów w kopii
              <span className="ui-hint block">Plik kopii nie jest szyfrowany. Bez obrazów analizy planów zostają w kopii, a same rysunki tylko na urządzeniach.</span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 text-sm">
            <Checkbox
              className="mt-0.5"
              checked={prefs.backupSignatures}
              onCheckedChange={(v) => setViewPref("backupSignatures", !!v)}
            />
            <span>
              Podpisy klientów w kopii
              <span className="ui-hint block">Plik kopii nie jest szyfrowany — kto go dostanie, zobaczy podpisy. Bez nich imię i data podpisu zostają, a obraz tylko na urządzeniach.</span>
            </span>
          </label>
        </Section>
        <ResetSectionButton title="kopia" keys={VIEW_PREF_GROUPS.kopia} />

        <SiteStorageSettings />
        <UnusedFilesCleanup />

        <Section title="Zdarzenia bezpieczeństwa">
          <SecurityLogPanel />
        </Section>

        <Section title="Diagnostyka">
          <div className={cn(cardVariant("inset"), "flex items-center justify-between gap-4 px-4 py-3")}>
            <div className="min-w-0">
              <p className="text-sm font-semibold">Raport diagnostyczny</p>
              <p className="ui-hint mt-0.5">
                Plik tekstowy z wersją aplikacji, stanem pamięci i synchronizacji oraz ostatnimi błędami. Bez treści notatek i bez kodu parowania. Nic nie jest wysyłane.
              </p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={handleDownloadReport} className="shrink-0 gap-1.5">
              <FileDown className="size-3.5" />Pobierz
            </Button>
          </div>
          <div className="space-y-2 px-1">
            <p className="text-sm font-semibold">Błędy na tym urządzeniu</p>
            <ErrorLogPanel />
          </div>
          <StudyUsageStats />
        </Section>
      </AdvancedBlock>

      <div className={cn(cardVariant("inset"), "p-3 text-xs text-muted-foreground space-y-1")}>
        <p className="font-semibold text-foreground">💡 Wskazówka</p>
        <p>Pełna kopia zawiera wszystkie notatki (w tym archiwum i kosz), etykiety, foldery, historię wersji, ustawienia oraz odznaki. Nie zawiera kodu parowania urządzeń. Przywrócenie zastąpi notatki w tej przeglądarce i odświeży aplikację.</p>
      </div>

      <Section title="O aplikacji">
        <AboutPanel />
      </Section>
    </div>
  );
}

/**
 * D1.3: „Ignoruj i pisz” — tylko gdy dokument wymaga nowszej wersji. Wymaganie mógł wpisać ktoś znający kod
 * synchronizacji, żeby zablokować zapis; obejście zostaje na tym urządzeniu.
 */
function DocFormatOverride() {
  const status = useDocFormatStatus(yjsStore.doc as never);
  if (status.tooNew.length === 0) return null;
  return (
    <div className={cn(cardVariant("status", "warning"), "flex items-center justify-between gap-4 bg-warning/10 px-4 py-3")} data-testid="doc-format-override">
      <div className="min-w-0">
        <p className="text-sm font-semibold">Dane wymagają nowszej wersji</p>
        <p className="ui-hint mt-0.5">
          {status.tooNew.map((f) => `${f.feature} (wersja ${f.required})`).join(", ")}. Najpierw zaktualizuj aplikację. Obejście tylko wtedy, gdy nikt w grupie nie ma nowszej wersji — wtedy wymaganie wpisał ktoś obcy.
        </p>
      </div>
      <Button type="button" size="sm" variant="outline" onClick={() => ignoreDocFormat(!status.ignored)} className="shrink-0">
        {status.ignored ? "Przywróć blokadę" : "Ignoruj i pisz"}
      </Button>
    </div>
  );
}

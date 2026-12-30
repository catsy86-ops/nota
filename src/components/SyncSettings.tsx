import { olderDevices, SCHEMA_VERSION } from "@/lib/formatSchema";
import { pairLink, pairTextIsV3 } from "@/lib/pairLink";
import { publicOrigin } from "@/lib/publicOrigin";
import { useEffect, useRef, useState } from "react";
import { scheduleClipboardClear } from "@/lib/clipboardClear";
import { lazyPart } from "@/lib/lazyOptional";
import { QRCodeSVG } from "qrcode.react";
import { Suspense } from "react";
const QrScanDialog = lazyPart(() => import("@/components/sync/QrScanDialog").then((m) => ({ default: m.QrScanDialog })));
import { Copy, Check, LogOut, Eye, EyeOff } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleRow } from "@/components/settings/SettingsShared";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Input } from "@/components/ui/input";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { GroupedCode, JOIN_CODE_INPUT_ID, JoinCodeField } from "@/components/sync/JoinCodeField";
import { NewCodeCard, PeerPausedCard, RekeyedCard, V2OnlyNotices } from "@/components/sync/SyncCodeNotices";
import { CodeChangePanel } from "@/components/sync/CodeChangePanel";
import { DeviceRegistryList } from "@/components/sync/DeviceRegistryList";
import { useRekeyRecord } from "@/lib/sync/rekeyRuntime";
import { legacyEndsAt, readLegacyIdle } from "@/lib/legacyRoomIdle";
import { toast } from "sonner";
import { deleteRelayRoom, getRelayUrl } from "@/lib/sync/relayRuntime";
import { format, formatDistanceToNow } from "date-fns";
import { RelayServer } from "@/components/sync/RelayServer";
import { SignalingServers } from "@/components/sync/SignalingServers";
import { SyncStatusCard } from "@/components/sync/SyncStatusCard";
import { seenOffline, useSeenDevices, useSyncedDevices } from "@/lib/syncSeen";
import { pl } from "date-fns/locale";
import {
  useSyncState, startPairing, joinWithCode, forgetPairing, wasShortCodeDropped, getLegacyRoom, setLegacyRoom, expireLegacyRoomIfIdle,
  codeFromPaste, codeKind, parseCode, CODE_LENGTH_SHORT, getDeviceName, setDeviceName, groupIsV3Only, useNewCodeProposal,
} from "@/lib/yjsSync";
import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { TAP } from "@/lib/platform";

interface Props {
  prefillCode?: string;
  /** Link parowania miał `v=3` — grupa nie ma pokoju v2. */
  prefillV3?: boolean;
}

export function SyncSettings({ prefillCode, prefillV3 }: Props) {
  const syncState = useSyncState();
  const proposal = useNewCodeProposal();
  const rekeyRecord = useRekeyRecord();
  const seen = useSeenDevices();
  const synced = useSyncedDevices();
  const syncedText = (name: string) => synced[name] ? ` · zsynchronizowano ${formatDistanceToNow(synced[name], { addSuffix: true, locale: pl })}` : "";
  const offline = seenOffline(seen, syncState.devices.map((d) => d.name));
  const [joinInput, setJoinInput] = useState("");
  const [joinLong, setJoinLong] = useState(false);
  // Kod, do którego odnosi się `v=3` z linku/skanu/wklejenia; ręczna zmiana kodu go unieważnia.
  const [v3For, setV3For] = useState<string | null>(null);
  const [shortOpen, setShortOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  // Z-16.1B: dołączenie z wymianą danych tego urządzenia na dane grupy (po przywróceniu całego dokumentu na innym).
  const [replaceLocal, setReplaceLocal] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [copied, setCopied] = useState(false);
  const cancelClear = useRef<() => void>(() => {});
  // S1.5(b): kod i QR dają cały dokument, więc nie wiszą na ekranie bez potrzeby (podgląd przez ramię, zrzut, udostępnianie ekranu).
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (!revealed) return;
    const hide = () => setRevealed(false);
    const timer = window.setTimeout(hide, 60_000);
    const onVisibility = () => { if (document.visibilityState === "hidden") hide(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", onVisibility); };
  }, [revealed]);
  const [forgetOpen, setForgetOpen] = useState(false);
  const [legacyRoom, setLegacyRoomState] = useState(() => getLegacyRoom());
  // U-3: po 30 dniach bez urządzeń w starym pokoju przełącznik sam się wyłącza, z komunikatem.
  useEffect(() => {
    if (expireLegacyRoomIfIdle()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- stan z zewnątrz (wygasły pokój, kod z linku) przy montażu
      setLegacyRoomState(false);
      toast.info("Zgodność ze starszą wersją wyłączona", { description: "Przez 30 dni żadne urządzenie nie łączyło się w starym pokoju." });
    }
  }, []);
  const [deviceName, setDeviceNameDraft] = useState(() => getDeviceName());

  /** Kod z linku, skanu albo wklejenia: pole przełącza się na długi kod, `v=3` zostaje przy tym kodzie. */
  function fillJoin(code: string, v3: boolean) {
    setJoinInput(code);
    setJoinLong(code.length > CODE_LENGTH_SHORT);
    setV3For(v3 ? code : null);
  }

  // U2.4: w grupie dołączenie do innej jest zwinięte; rozwija je link parowania i „Sparuj ponownie”.
  const [joinOpen, setJoinOpen] = useState(() => !!prefillCode);
  useEffect(() => {
    if (prefillCode) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- stan z zewnątrz (wygasły pokój, kod z linku) przy montażu
      fillJoin(codeFromPaste(prefillCode), prefillV3 === true);
      setJoinOpen(true);
    }
  }, [prefillCode, prefillV3]);

  function handleRename() {
    setDeviceName(deviceName);
    setDeviceNameDraft(getDeviceName());
    toast.success("Zapisano nazwę urządzenia");
  }

  const joinCode = parseCode(joinInput).code;
  const joinReady = !!joinCode;

  function handleJoin() {
    if (!joinCode) return;
    if (replaceLocal) { setConfirmReplace(true); return; }
    if (!joinWithCode(joinCode, { v3: v3For === joinCode })) return;
    setV3For(null);
    toast.success("Dołączono do grupy synchronizacji");
  }

  async function joinReplacing() {
    if (!joinCode) return;
    setReplacing(true);
    try {
      const { requestDocReplace } = await import("@/lib/docReplace");
      await requestDocReplace({ kind: "empty", join: joinCode, v3: v3For === joinCode });
    } catch (err) {
      setReplacing(false);
      setConfirmReplace(false);
      toast.error("Nie zaczęto wymiany danych" + (err instanceof Error ? `: ${err.message}` : "") + ". Dane są bez zmian.");
    }
  }

  function focusJoin() {
    setJoinOpen(true);
    // Rozwinięcie „Dołącz do innej grupy” renderuje pole dopiero w następnej klatce.
    requestAnimationFrame(() => {
      const el = document.getElementById(JOIN_CODE_INPUT_ID);
      el?.scrollIntoView({ block: "center" });
      el?.focus();
    });
  }

  function handleNewGroup() {
    startPairing();
    toast.success("Nowa grupa gotowa — pokaż kod i zeskanuj go na drugim urządzeniu");
  }

  /** „Kod do przepisania ręcznie” (S2.2): krótki kod zastępuje obecny. */
  function handleShortCode() {
    startPairing("short");
    toast.success("Nowy krótki kod gotowy — wpisz go na pozostałych urządzeniach");
  }

  function handleForget() {
    forgetPairing();
    setJoinInput("");
    toast.success("Odłączono to urządzenie");
  }

  /** Odłącza i kasuje dane grupy z przekaźnika (dla wszystkich urządzeń). Kod jest potrzebny, więc kasujemy przed odłączeniem. */
  async function handleForgetAndDelete() {
    const code = syncState.code;
    const gone = code ? await deleteRelayRoom(code) : false;
    handleForget();
    if (gone) toast.success("Dane grupy usunięte z przekaźnika");
    else toast.error("Nie udało się usunąć danych z przekaźnika", { description: "Wygasną same po 180 dniach bez zapisu." });
  }

  async function handleCopy() {
    if (!syncState.code) return;
    try {
      await navigator.clipboard.writeText(syncState.code);
      // Kod wpuszcza do grupy, więc nie zostaje w schowku (jak kod awaryjny Skarbca).
      cancelClear.current();
      cancelClear.current = scheduleClipboardClear(syncState.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Nie udało się skopiować kodu");
    }
  }

  const pairUrl = syncState.code
    ? pairLink(publicOrigin(), window.location.pathname, syncState.code, groupIsV3Only())
    : "";
  const codeIsLong = !!syncState.code && codeKind(syncState.code) === "long";
  const legacyIdle = legacyRoom ? readLegacyIdle() : null;

  const inGroup = !!syncState.code;
  const rekeyed = syncState.status === "rekeyed";

  const joinForm = (
    <>
      <Suspense fallback={null}>
        {scanOpen && <QrScanDialog open={scanOpen} onOpenChange={setScanOpen} onCode={(c, raw) => { fillJoin(c, pairTextIsV3(raw)); toast.success(`Kod odczytany — ${TAP.toLowerCase()} „Dołącz”`); }} />}
      </Suspense>
      <form
        className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center"
        onSubmit={(e) => { e.preventDefault(); handleJoin(); }}
      >
        <JoinCodeField
          value={joinInput}
          long={joinLong}
          onChange={(code, long) => { setJoinInput(code); setJoinLong(long); }}
          onPasteText={(text) => { const code = codeFromPaste(text); setV3For(pairTextIsV3(text) ? code : null); }}
        />
        <Button type="button" variant="outline" onClick={() => setScanOpen(true)} className="coarse:h-11">Zeskanuj kod</Button>
        <Button type="submit" disabled={!joinReady} className="coarse:h-11">Dołącz</Button>
      </form>
      <label className="flex items-start gap-2 text-xs">
        <Checkbox className="mt-0.5" checked={replaceLocal} onCheckedChange={(v) => setReplaceLocal(v === true)} />
        <span>
          Zastąp dane na tym urządzeniu danymi grupy
          <span className="ui-hint block">Gdy na innym urządzeniu przywrócono cały dokument z kopii. Bez tego dane tego urządzenia scalą się z grupą i cofną przywrócenie.</span>
        </span>
      </label>
      <AlertDialog open={confirmReplace} onOpenChange={(o) => { if (!replacing) setConfirmReplace(o); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Zastąpić dane na tym urządzeniu?</AlertDialogTitle>
            <AlertDialogDescription>
              Wszystkie dane w aplikacji na tym urządzeniu zostaną usunięte i zastąpione danymi grupy (zostanie ich kopia na 30 dni w Ustawieniach → Kopia i dane). Aplikacja przeładuje się, także w innych otwartych kartach.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={replacing}>Anuluj</AlertDialogCancel>
            <AlertDialogAction disabled={replacing} onClick={(e) => { e.preventDefault(); void joinReplacing(); }}>
              {replacing ? "Zapisuję kopię obecnych danych…" : "Zastąp i dołącz"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <p id="sync-join-hint" className="ui-hint">
        Kod z drugiego urządzenia (12 albo 28 znaków) — możesz wkleić cały link. Starszy, 8-znakowy kod już nie zadziała — wygeneruj nowy.{" "}
        <button
          type="button"
          className="underline underline-offset-2 hover:text-foreground"
          onClick={() => { setJoinLong(!joinLong); setJoinInput(""); setV3For(null); }}
        >
          {joinLong ? "Mam kod 12-znakowy" : "Mam kod 28-znakowy"}
        </button>
      </p>
    </>
  );

  const deviceNameForm = (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => { e.preventDefault(); handleRename(); }}
    >
      <div className="flex-1 min-w-0 space-y-1">
        <label htmlFor="sync-device-name" className="text-xs text-muted-foreground">Nazwa tego urządzenia</label>
        <Input id="sync-device-name" value={deviceName} maxLength={40} onChange={(e) => setDeviceNameDraft(e.target.value)} />
      </div>
      <Button type="submit" variant="outline" className="coarse:h-11">Zapisz</Button>
    </form>
  );

  return (
    <div className="space-y-4">
      <SyncStatusCard />

      {rekeyed && <RekeyedCard onPairAgain={focusJoin} />}
      {!rekeyed && proposal.kind && <NewCodeCard kind={proposal.kind} />}
      {syncState.status !== "disabled" && !rekeyed && syncState.p2pPausedUntil > 0 && (
        <PeerPausedCard until={syncState.p2pPausedUntil} pausesToday={syncState.p2pPausesToday} />
      )}

      {wasShortCodeDropped() && (
        <div role="alert" className={cn(cardVariant("status", "warning"), "bg-warning/10 p-3 text-xs space-y-2")}>
          <h3 className="font-semibold text-foreground">Synchronizacja wyłączona: kod był za krótki</h3>
          <p className="text-muted-foreground">
            Kody z 8 znaków dało się odgadnąć, więc już nie działają. Wygeneruj nowy kod i zeskanuj go albo wpisz na pozostałych urządzeniach.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => { startPairing(); toast.success("Nowy kod gotowy — wpisz go na pozostałych urządzeniach"); }}
          >
            Wygeneruj nowy kod
          </Button>
        </div>
      )}

      {/* U2.4: bez grupy — dwa wybory zamiast listy kart; nowa grupa jest pierwsza, bo bez niej drugie urządzenie nie ma do czego dołączyć (U3.6). */}
      {!inGroup && (
        <div className="space-y-3" data-testid="sync-no-group">
          <section className={cn(cardVariant("inset"), "p-4 space-y-3")} aria-labelledby="sync-new-group">
            <div>
              <h3 id="sync-new-group" className="text-sm font-semibold">Zacznij nową grupę</h3>
              <p className="ui-hint mt-0.5">To pierwsze urządzenie. Dostaniesz kod i QR do zeskanowania na następnych.</p>
            </div>
            <Button type="button" variant="outline" onClick={handleNewGroup} className="w-full sm:w-auto coarse:h-11">Zacznij nową grupę</Button>
          </section>
          <section className={cn(cardVariant("inset"), "p-4 space-y-3")} aria-labelledby="sync-have-group">
            <div>
              <h3 id="sync-have-group" className="text-sm font-semibold">Mam już grupę</h3>
              <p className="ui-hint mt-0.5">Wpisz albo zeskanuj kod z urządzenia, które już synchronizuje.</p>
            </div>
            {joinForm}
          </section>
          <p className="ui-hint px-1">Urządzenia odnajdują się przez publiczne serwery, więc połączenie nie zawsze się uda. Pewniejsze jest przeniesienie danych plikiem, niżej w „Synchronizacja przez plik”.</p>
          <div className={cn(cardVariant("inset"), "p-4")}>{deviceNameForm}</div>
        </div>
      )}

      {inGroup && (
        <div className={cn(cardVariant("inset"), "p-4 space-y-3")}>
          <h3 className="section-caps">Urządzenia w grupie</h3>
          <V2OnlyNotices />
          {olderDevices(syncState.devices).length > 0 && (
            <p role="status" className="rounded-control border border-warning/50 bg-warning/10 px-3 py-2 text-xs text-foreground">
              {olderDevices(syncState.devices).map((d) => d.name).join(", ")} ma starszą wersję aplikacji — część danych może być na nim niewidoczna. Zaktualizuj go.
            </p>
          )}
          {syncState.devices.length > 0 ? (
            <ul className="space-y-1 text-sm" aria-label="Połączone urządzenia">
              {syncState.devices.map((d) => (
                <li key={d.id} className="flex items-center gap-2">
                  <span className="size-2 rounded-full bg-success shrink-0" aria-hidden="true" />
                  {d.name}
                  {d.version && <span className="text-xs text-muted-foreground">· wersja {d.version}</span>}
                  {synced[d.name] && <span className="text-xs text-muted-foreground">{syncedText(d.name)}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="ui-hint">Żadne inne urządzenie nie jest teraz połączone.</p>
          )}
          {offline.length > 0 && (
            <div data-testid="sync-seen">
              <p className="ui-hint">Ostatnio widziane</p>
              <ul className="mt-1 space-y-1 text-sm" aria-label="Ostatnio widziane urządzenia">
                {offline.slice(0, 6).map((d) => (
                  <li key={d.name} className="flex items-center gap-2">
                    <span className="size-2 rounded-full bg-muted-foreground/40 shrink-0" aria-hidden="true" />
                    {d.name}
                    <span className="text-xs text-muted-foreground">· widziane {formatDistanceToNow(d.at, { addSuffix: true, locale: pl })}{syncedText(d.name)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <DeviceRegistryList />
          {/* Q4.1: szczegóły ze wskaźnika w nagłówku — wersja formatu danych tego urządzenia obok wersji innych. */}
          <p className="text-2xs text-muted-foreground" data-testid="sync-format">Format danych na tym urządzeniu: wersja {SCHEMA_VERSION}.</p>
          {deviceNameForm}
        </div>
      )}

      {inGroup && (
        <div className={cn(cardVariant("inset"), "p-4 space-y-3 text-center")}>
          <h3 className="section-caps">Dodaj urządzenie</h3>
          <p className="ui-hint">
            Zeskanuj kod aparatem na drugim urządzeniu albo wpisz go ręcznie poniżej.
            {codeIsLong && " Oba urządzenia muszą mieć aktualną wersję aplikacji."}
          </p>
          {revealed ? (
            <>
              <div className="flex justify-center">
                <div className="bg-white p-2 rounded-field">
                  <QRCodeSVG value={pairUrl} size={140} title="Kod QR do sparowania urządzenia" />
                </div>
              </div>
              <div className="flex items-center justify-center gap-2">
                <GroupedCode code={syncState.code!} />
                <Button type="button" size="sm" variant="ghost" onClick={handleCopy} aria-label="Kopiuj kod" className="h-7 px-2 coarse:h-11 coarse:px-3">
                  {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                </Button>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => setRevealed(false)} className="text-muted-foreground gap-1.5 coarse:h-11">
                <EyeOff className="size-3.5" /> Ukryj kod
              </Button>
              <p className="ui-hint">Kod ukryje się sam po minucie.</p>
            </>
          ) : (
            <Button type="button" variant="outline" onClick={() => setRevealed(true)} className="gap-1.5 coarse:h-11">
              <Eye className="size-4" /> Pokaż kod i QR
            </Button>
          )}
          {codeIsLong && (
            <div className="flex justify-center">
              <Button type="button" variant="ghost" size="sm" onClick={() => setShortOpen(true)} className="text-muted-foreground coarse:h-11">
                Kod do przepisania ręcznie
              </Button>
            </div>
          )}
          <AlertDialog open={shortOpen} onOpenChange={setShortOpen}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Utworzyć krótki kod?</AlertDialogTitle>
                <AlertDialogDescription>
                  Krótki kod łatwiej przepisać, ale słabiej chroni przed zgadywaniem przez operatora serwera pośredniczącego.
                  Jeśli możesz, zeskanuj kod QR. Krótki kod zastąpi obecny — urządzenia, które już go użyły, trzeba będzie sparować ponownie.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Anuluj</AlertDialogCancel>
                <AlertDialogAction onClick={() => { setShortOpen(false); handleShortCode(); }}>Utwórz krótki kod</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      )}

      {/* Wymiana kodu (Z-15.3): przy działającej grupie albo gdy wymiana już trwa (także w kroku po przełączeniu). */}
      {((inGroup && !rekeyed) || rekeyRecord) && <CodeChangePanel />}

      {inGroup && (
        <details
          className={cn(cardVariant("inset"), "disclosure group p-4 space-y-2")}
          open={joinOpen || rekeyed}
          onToggle={(e) => setJoinOpen((e.currentTarget as HTMLDetailsElement).open)}
        >
          <summary className="cursor-pointer text-sm font-semibold text-foreground select-none">Dołącz do innej grupy</summary>
          <div className="mt-3 space-y-2">{joinForm}</div>
        </details>
      )}

      <SignalingServers />

      <RelayServer />

      {/* Kod długi nigdy nie dołącza do starego pokoju — starsza wersja go nie przyjmie (S2.2). */}
      {!codeIsLong && (
        <div className="space-y-1">
          <ToggleRow
            label="Zgodność ze starszą wersją aplikacji"
            desc="Włącz tylko na czas wymiany starego urządzenia. Stary pokój ma słabą nazwę, z której serwer sygnalizacyjny może odzyskać kod parowania — po aktualizacji wszystkich urządzeń wyłącz."
            checked={legacyRoom}
            onCheck={(on) => { setLegacyRoom(on); setLegacyRoomState(on); }}
          />
          {legacyIdle && (
            <p className="px-1 text-2xs text-muted-foreground" data-testid="legacy-ends-at">
              Zgodność wyłączy się {format(legacyEndsAt(legacyIdle), "dd.MM")} (wcześniej, jeśli stare urządzenie nie pojawi się przez 30 dni).
            </p>
          )}
        </div>
      )}

      <div className={cn(cardVariant("inset"), "p-3 text-xs text-muted-foreground space-y-2")}>
        <h3 className="font-semibold text-foreground">Jak to działa</h3>
        <ul className="list-disc pl-4 space-y-1">
          <li>Urządzenia łączą się bezpośrednio, bez chmury i konta. Publiczne serwery pomagają tylko nawiązać połączenie — treść notatek przez nie nie przechodzi.</li>
          <li>Zmiany wymieniają się, gdy oba urządzenia są online w tym samym czasie. Jeśli jedno jest offline, dogoni przy najbliższym wspólnym połączeniu.</li>
          <li>Pierwsza synchronizacja łączy notatki i Grafik zmian z obu urządzeń — nic nie jest kasowane. Ten sam dzień grafiku zmieniony na obu urządzeniach zostaje w jednej wersji.</li>
          <li>Obrazy idą osobnym kanałem: nowy obrazek trafia na drugie urządzenie, gdy oba są online przy dodaniu albo przy kolejnym połączeniu.</li>
        </ul>
      </div>

      {/* U2.4: odłączenie na samym dole — rzadkie i nieodwracalne bez kodu z innego urządzenia. */}
      {inGroup && (
        <div className="flex justify-center">
          <Button type="button" variant="ghost" size="sm" onClick={() => setForgetOpen(true)} className="text-muted-foreground hover:text-destructive-ink gap-1.5 coarse:h-11">
            <LogOut className="size-3.5" /> Odłącz to urządzenie
          </Button>
          {/* Odłączenie działa tylko na tym urządzeniu; bez potwierdzenia łatwo to kliknąć przez pomyłkę. */}
          <AlertDialog open={forgetOpen} onOpenChange={setForgetOpen}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Odłączyć to urządzenie?</AlertDialogTitle>
                <AlertDialogDescription>
                  Pozostałe urządzenia zostaną w grupie i dalej się ze sobą synchronizują. Ta przeglądarka przestanie się synchronizować
                  i dostanie nowy kod. Dane w niej zostaną. Żeby wrócić, trzeba wpisać kod z innego urządzenia.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Anuluj</AlertDialogCancel>
                {getRelayUrl() && (
                  <AlertDialogAction className={buttonVariants({ variant: "outline" })} onClick={() => { setForgetOpen(false); void handleForgetAndDelete(); }} data-testid="forget-and-delete-relay">
                    Odłącz i usuń z przekaźnika (wszystkie urządzenia)
                  </AlertDialogAction>
                )}
                <AlertDialogAction className={buttonVariants({ variant: "destructive" })} onClick={() => { setForgetOpen(false); handleForget(); }}>Odłącz</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      )}
    </div>
  );
}

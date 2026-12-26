import { useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { pl } from "date-fns/locale";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { LocalServerNote } from "@/components/settings/LocalServerNote";
import { relayErrorHint } from "@/lib/sync/relayErrorHint";
import { acknowledgeRelayWarning, checkRelay, getRelayUrl, setRelayUrl, useRelayView, validRelayUrl, type RelayView } from "@/lib/sync/relayRuntime";
import { restartRelay, useSyncState } from "@/lib/yjsSync";
import { cn } from "@/lib/utils";

/**
 * Przekaźnik E2E (opcjonalny): zmiany docierają także wtedy, gdy drugie urządzenie jest wyłączone.
 * Serwer widzi tylko zaszyfrowane wpisy — patrz `relay-server/README.md`.
 */
export function RelayServer() {
  const sync = useSyncState();
  const view = useRelayView();
  const [saved, setSaved] = useState(() => getRelayUrl());
  const [draft, setDraft] = useState(() => saved);
  const valid = validRelayUrl(draft);
  // Pusty pole znaczy „wyłącz”; niepoprawny adres nie da się zapisać.
  const nextUrl = draft.trim() === "" ? "" : valid;
  const [probe, setProbe] = useState<string | null>(null);

  async function handleTest() {
    const target = valid ?? saved;
    if (!target) return;
    setProbe("Sprawdzam…");
    const r = await checkRelay(target);
    setProbe(r.ok ? `Przekaźnik odpowiada (pokoi: ${r.rooms}).` : r.reason);
  }

  function handleSave() {
    setRelayUrl(draft);
    const url = getRelayUrl();
    setSaved(url);
    setDraft(url);
    // Zmiana adresu działa od razu, jeśli synchronizacja już trwa.
    // Przez bramkę wymiany kodu: w `rekeyed` przekaźnik stoi.
    restartRelay();
    toast.success(url ? "Zapisano przekaźnik" : "Wyłączono przekaźnik");
  }

  return (
    <details className={cn(cardVariant("inset"), "disclosure group p-3 text-xs")} open={saved !== "" || undefined}>
      <summary className="cursor-pointer font-semibold text-foreground select-none">
        Przekaźnik {saved ? "(włączony)" : "(wyłączony)"}
      </summary>
      <div className="mt-3 space-y-2">
        <p className="text-muted-foreground">
          Zmiany dochodzą nawet wtedy, gdy drugie urządzenie jest wyłączone. Serwer przechowuje
          zaszyfrowany zapis i nie zna treści ani kodu synchronizacji. Pusty adres = tylko połączenie
          bezpośrednie między urządzeniami.
        </p>
        <label htmlFor="relay-url" className="sr-only">Adres przekaźnika</label>
        <Input
          id="relay-url"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="https://sync.example.com"
          spellCheck={false}
          inputMode="url"
          className="font-mono text-base sm:text-xs"
        />
        {draft.trim() !== "" && !valid && (
          <p className="text-destructive-ink">Adres musi zaczynać się od https:// (albo http://localhost).</p>
        )}
        {valid && <LocalServerNote urls={[draft]} />}
        <p className="flex items-start gap-2 text-foreground" aria-live="polite">
          <span aria-hidden className={`mt-1 inline-block size-2 shrink-0 rounded-full ${relayDotClass(view.status, sync.status)}`} />
          <span>{relayStatusText(view, sync.status)}</span>
        </p>
        <RelayErrorAction view={view} />
        {probe && <p className="text-muted-foreground" aria-live="polite">{probe}</p>}
        {view.warning && (
          <div role="alert" className={cn(cardVariant("status", "warning"), "space-y-2 bg-warning/10 p-2 text-foreground")}>
            <p>{RELAY_WARNING_TEXT[view.warning]}</p>
            <div className="flex justify-end">
              <Button type="button" size="sm" variant="outline" onClick={() => void acknowledgeRelayWarning()}>Rozumiem</Button>
            </div>
          </div>
        )}
        <div className="flex justify-end gap-2">
          {saved && <Button type="button" size="sm" variant="ghost" onClick={() => setDraft("")}>Wyczyść</Button>}
          <Button type="button" size="sm" variant="outline" onClick={handleTest} disabled={!(valid ?? saved)}>Testuj</Button>
          <Button type="button" size="sm" onClick={handleSave} disabled={nextUrl === null || nextUrl === saved}>
            Zapisz przekaźnik
          </Button>
        </div>
      </div>
    </details>
  );
}

/** S2.3: ostrzeżenia o serwerze przekaźnika (`docs-zrobione/plan-wiadomosci-i-cofniecia.md` §2.2). */
const RELAY_WARNING_TEXT: Record<NonNullable<RelayView["warning"]>, string> = {
  rollback:
    "Serwer pośredniczący cofnął się do starszego stanu. Twoje dane są bezpieczne na tym urządzeniu i zostały wysłane ponownie. Jeśli to nie Twój serwer albo zdarza się to znowu — zmień serwer.",
  "reset-loop":
    "Serwer pośredniczący kilka razy w ciągu doby zaczynał zapis od nowa. Twoje dane są bezpieczne na tym urządzeniu i zostały wysłane ponownie. Jeśli to się powtarza — sprawdź serwer albo zmień go.",
  split:
    "Inne urządzenie w grupie widzi na serwerze pośredniczącym inny stan niż to. Część zmian mogła tu nie dotrzeć. Twoje dane są bezpieczne na tym urządzeniu. Jeśli to nie Twój serwer albo zdarza się to znowu — zmień serwer.",
};

/** Kropka przy statusie: kolor niesie stan wizualnie, tekst obok mówi to samo dla czytnika. */
function relayDotClass(status: RelayView["status"], syncStatus: string): string {
  if (!getRelayUrl() || syncStatus === "disabled") return "bg-muted-foreground/40";
  switch (status) {
    case "online":
      return "bg-success";
    case "connecting":
      return "bg-muted-foreground motion-safe:animate-pulse";
    case "offline":
      return "bg-warning";
    case "error":
      return "bg-destructive";
    default:
      return "bg-muted-foreground/40";
  }
}

function relayStatusText(view: RelayView, syncStatus: string): string {
  if (!getRelayUrl()) return "Wyłączony.";
  if (syncStatus === "disabled") return "Synchronizacja jest wyłączona — przekaźnik wystartuje razem z nią.";
  switch (view.status) {
    case "online":
      return view.syncedAt ? `Połączono. Ostatnio zsynchronizowano ${formatDistanceToNow(view.syncedAt, { addSuffix: true, locale: pl })}.` : "Połączono.";
    case "connecting":
      return "Łączenie z przekaźnikiem…";
    case "offline":
      return "Brak połączenia z przekaźnikiem. Połączy się samo, gdy sieć wróci.";
    case "error":
      return relayErrorHint(view.code)?.text ?? view.detail ?? "Przekaźnik zgłasza błąd.";
    default:
      return view.elsewhere ? "Synchronizuje inna karta tej przeglądarki — ta przejmie, gdy tamta się zamknie." : "Czeka na start.";
  }
}

/** Przycisk przy wskazówce błędu (ROOM_FULL → panel „Zmiana kodu”), gdy panel jest na stronie. */
function RelayErrorAction({ view }: { view: RelayView }) {
  const action = view.status === "error" ? relayErrorHint(view.code)?.action : undefined;
  if (!action) return null;
  function go() {
    const el = document.querySelector<HTMLElement>(`[data-testid="${action!.target}"]`);
    if (!el) return;
    el.scrollIntoView({ block: "start", behavior: "smooth" });
    el.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }
  return (
    <div className="flex justify-end">
      <Button type="button" size="sm" variant="outline" onClick={go} data-testid="relay-error-action">{action.label}</Button>
    </div>
  );
}

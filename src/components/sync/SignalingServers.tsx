import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { LocalServerNote } from "@/components/settings/LocalServerNote";
import { getSignalingServers, parseSignalingList, setSignalingServers } from "@/lib/yjsSync";
import { cn } from "@/lib/utils";

/**
 * Własne serwery sygnalizacyjne. Publiczne serwery `y-webrtc` to cudza
 * infrastruktura — gdy znikną, sync cicho przestanie działać. Domyślnie puste.
 */
export function SignalingServers() {
  const [saved, setSaved] = useState(() => getSignalingServers());
  const [draft, setDraft] = useState(() => saved.join("\n"));
  const { valid, invalid } = parseSignalingList(draft);
  const dirty = valid.join("\n") !== saved.join("\n");

  function handleSave() {
    setSignalingServers(valid);
    setSaved(valid);
    setDraft(valid.join("\n"));
    toast.success(valid.length ? "Zapisano serwery łączące urządzenia" : "Przywrócono domyślne serwery");
  }

  return (
    <details className={cn(cardVariant("inset"), "disclosure group p-3 text-xs")} open={saved.length > 0 || undefined}>
      <summary className="cursor-pointer font-semibold text-foreground select-none">
        Serwery łączące urządzenia {saved.length > 0 ? `(własne: ${saved.length})` : "(domyślne)"}
      </summary>
      <div className="mt-3 space-y-2">
        <p className="text-muted-foreground">
          Pomagają urządzeniom się odnaleźć — treść notatek przez nie nie przechodzi. Puste pole to
          publiczne serwery Yjs. Wszystkie urządzenia w grupie muszą mieć tę samą listę.
        </p>
        <p className="text-foreground">
          Uwaga: zmiana tylko na jednym urządzeniu może je odłączyć od grupy — tam, gdzie lista się nie zgadza, urządzenia się nie znajdą. Zmień listę na wszystkich urządzeniach tak samo, zanim wrócisz do synchronizacji.
        </p>
        <label htmlFor="signaling-servers" className="sr-only">Adresy serwerów, po jednym w linii</label>
        <textarea
          id="signaling-servers"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="wss://sygnalizacja.example.com"
          rows={3}
          spellCheck={false}
          className="w-full rounded-control border border-input bg-background px-3 py-2 font-mono text-base sm:text-xs ring-offset-background placeholder:text-muted-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        />
        {invalid.length > 0 && (
          <p className="text-destructive-ink">
            Nie zostanie zapisane (adres musi zaczynać się od wss://, a ws:// tylko na tym komputerze): {invalid.join(", ")}
          </p>
        )}
        <LocalServerNote urls={valid} />
        <div className="flex justify-end gap-2">
          {saved.length > 0 && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setDraft("")}>Wyczyść</Button>
          )}
          <Button type="button" size="sm" onClick={handleSave} disabled={!dirty}>Zapisz serwery</Button>
        </div>
      </div>
    </details>
  );
}

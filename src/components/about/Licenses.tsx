import { useState } from "react";
import { Button } from "@/components/ui/button";
import { sameOriginFetch } from "@/lib/net/endpoints";

/** Początek pliku z `scripts/licencje.mjs`; bez niego serwer podstawił stronę główną zamiast spisu. */
const HEADER = "NOTKI — licencje";

/** Licencje bibliotek (krok 6.3): plik powstaje przy budowaniu i wczytuje się dopiero po stuknięciu. */
export function Licenses() {
  const [state, setState] = useState<{ phase: "idle" | "loading" | "error" } | { phase: "ready"; text: string }>({ phase: "idle" });

  async function load() {
    setState({ phase: "loading" });
    try {
      const res = await sameOriginFetch("/licencje.txt");
      const text = await res.text();
      if (!res.ok || !text.startsWith(HEADER)) throw new Error("no licence file");
      setState({ phase: "ready", text });
    } catch {
      setState({ phase: "error" });
    }
  }

  if (state.phase === "ready") {
    return (
      <pre tabIndex={0} role="region" aria-label="Licencje bibliotek" className="max-h-80 overflow-auto whitespace-pre-wrap font-mono text-xs outline-hidden wrap-anywhere focus-visible:ring-2 focus-visible:ring-ring">
        {state.text}
      </pre>
    );
  }
  return (
    <>
      <p className="ui-hint">Aplikacja korzysta z bibliotek i krojów pisma innych autorów, na ich licencjach.</p>
      <Button type="button" variant="outline" size="sm" disabled={state.phase === "loading"} onClick={() => void load()} className="mt-2 coarse:h-11">
        {state.phase === "loading" ? "Wczytuję…" : "Pokaż licencje"}
      </Button>
      {state.phase === "error" && <p role="alert" className="mt-2 text-sm">Nie udało się wczytać licencji. Połącz się z internetem i spróbuj ponownie.</p>}
    </>
  );
}

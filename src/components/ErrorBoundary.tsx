import { cardVariant } from "@/components/ui/card";
import { APP_NAME } from "@/lib/appName";
import { AI_CACHE_PREFIX } from "@/lib/ai/modelEvents";
import { IDB_RESET } from "@/lib/storage/names";
import { cn } from "@/lib/utils";
import { isChunkError } from "@/lib/chunkError";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { TriangleAlert, RotateCcw, Trash } from "lucide-react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("ErrorBoundary caught:", error, info);
  }

  private handleReset = () => {
    this.setState({ error: null });
  };

  private handleReload = () => {
    window.location.reload();
  };

  private handleClearAndReload = () => {
    if (!confirm(`Wyczyścić lokalne dane aplikacji ${APP_NAME} i odświeżyć? Notatki zostaną usunięte z tej przeglądarki.`)) return;
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("kaczy") || k.startsWith("dash-notes"))
        .forEach((k) => localStorage.removeItem(k));
    } catch {
      /* ignore */
    }
    // Notes themselves live in IndexedDB (Yjs doc, image bytes, idb-keyval's "keyval-store" for older data), not
    // localStorage — a corrupted IndexedDB state is the most likely real crash cause, so the "nuclear reset" has to
    // actually remove those databases or it fixes nothing. Names come from `names.ts`, not from the modules that
    // own them, so this file does not open a DB by importing its store.
    const deleteDb = (name: string) =>
      new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase(name);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      });
    Promise.all([...IDB_RESET.map(deleteDb),
      // Faza 9: model (~150 MB) w Cache Storage.
      typeof caches === "undefined" ? Promise.resolve() : caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(AI_CACHE_PREFIX)).map((k) => caches.delete(k)))).then(() => undefined)])
      .catch(() => { /* ignore */ })
      .finally(() => window.location.reload());
  };

  render() {
    if (!this.state.error) return this.props.children;
    // Ponowienie nic nie da (React pamięta nieudane `lazy`), a kasowanie danych byłoby tu czystą stratą.
    const chunk = isChunkError(this.state.error.message);

    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-background">
        <div className={cn(cardVariant("raised"), "max-w-md w-full p-6 text-center space-y-4")}>
          <div className="mx-auto size-14 rounded-full bg-destructive/10 flex items-center justify-center">
            <TriangleAlert className="size-7 text-destructive-ink" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-display font-bold">{chunk ? "Nie wczytała się część aplikacji" : "Coś poszło nie tak"}</h1>
            <p className="text-sm text-muted-foreground">
              {chunk
                ? "Sprawdź internet i odśwież stronę. Zapisane notatki są bezpieczne."
                : "Aplikacja napotkała nieoczekiwany błąd. Spróbuj ponownie lub odśwież stronę."}
            </p>
          </div>
          {!chunk && this.state.error.message && (
            <pre className="text-left text-xs bg-muted/50 rounded-control p-2 overflow-auto max-h-32 text-muted-foreground">
              {this.state.error.message}
            </pre>
          )}
          <div className="flex flex-col gap-2">
            {!chunk && (
              <Button onClick={this.handleReset} className="gap-2">
                <RotateCcw className="size-4" /> Spróbuj ponownie
              </Button>
            )}
            <Button onClick={this.handleReload} variant={chunk ? "default" : "outline"} className="gap-2">
              <RotateCcw className="size-4" /> Odśwież stronę
            </Button>
            {!chunk && (
              <Button onClick={this.handleClearAndReload} variant="ghost" size="sm" className="gap-2 text-muted-foreground hover:text-destructive-ink">
                <Trash className="size-3.5" /> Wyczyść dane lokalne i odśwież
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }
}

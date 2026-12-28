import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { toast } from "@/lib/notify";
import { logDiag } from "@/lib/diagnostics";
import { sameOriginFetch } from "@/lib/net/endpoints";
import type { SharedInbox } from "@/lib/shareInbox";

interface Incoming {
  /** Nazwa skrótu z ikony (`res/xml/shortcuts.xml`). */
  shortcut?: string;
  /** Udostępnione zdjęcia albo tekst; bez tego plik jest rysunkiem do Planów. */
  shared?: boolean;
  title?: string;
  text?: string;
  files?: { path: string; name: string; type: string }[];
  skipped?: number;
  error?: "size" | "read";
}

interface OpenFilePlugin {
  take(): Promise<Incoming>;
  done(options: { path: string }): Promise<void>;
  addListener(event: "file", listener: () => void): Promise<PluginListenerHandle>;
}

/** Wtyczka z `android/app/src/main/java/pl/kaczy/notki/OpenFilePlugin.java`. Moduł wczytywany tylko w powłoce. */
const OpenFile = registerPlugin<OpenFilePlugin>("OpenFile");

/** Skróty z ikony. Nazwa przychodzi z zamiaru, który może wysłać każda aplikacja, więc adres bierzemy tylko stąd. `null` = nowa notatka. */
export const SHORTCUTS = new Map<string, string | null>([
  ["photo", "/praca?zdjecie=1"],
  ["voice", "/praca?wpis=1&glos=1"],
  ["note", null],
  ["endday", "/praca?raport=koniec"],
]);

interface Handlers {
  onDrawing: (file: File) => void;
  onShared: (received: SharedInbox) => void;
  onShortcut: (url: string | null) => void;
}

async function load(f: { path: string; name: string; type: string }, fallback: string): Promise<File> {
  const res = await sameOriginFetch(Capacitor.convertFileSrc(f.path));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  return new File([blob], f.name || fallback, { type: f.type || blob.type });
}

/**
 * APK: to, co przyszło z innej aplikacji albo ze skrótu, czeka po stronie telefonu, aż aplikacja się wczyta. Tu pliki
 * trafiają do pamięci, a kopie na dysku znikają. Rodzaj rysunku sprawdza „Nowa analiza” po bajtach.
 */
export async function startOpenFiles({ onDrawing, onShared, onShortcut }: Handlers): Promise<void> {
  const drain = async () => {
    const got = await OpenFile.take();
    if (got.shortcut) {
      const url = SHORTCUTS.get(got.shortcut);
      if (url !== undefined) onShortcut(url);
      return;
    }
    if (got.error) {
      toast.error(got.error === "size" ? "Plik jest za duży" : "Nie udało się otworzyć pliku", {
        description: got.error === "size" && !got.shared ? "Plany przyjmują PDF do 50 MB i DXF do 80 MB." : "Zapisz go w telefonie i spróbuj jeszcze raz.",
      });
      return;
    }
    const incoming = got.files ?? [];
    if (!got.shared && incoming.length === 0) return;
    const files: File[] = [];
    let skipped = got.skipped ?? 0;
    for (const f of incoming) {
      try {
        files.push(await load(f, got.shared ? "Zdjęcie" : "Plan"));
      } catch (e) {
        skipped++;
        logDiag("warn", "plans", "plik z innej aplikacji", e);
      } finally {
        void OpenFile.done({ path: f.path }).catch(() => undefined);
      }
    }
    if (incoming.length > 0 && files.length === 0) {
      toast.error("Nie udało się otworzyć pliku", { description: "Spróbuj jeszcze raz." });
      return;
    }
    if (!got.shared) { onDrawing(files[0]); return; }
    if (files.length === 0 && !got.title && !got.text) return;
    onShared({ query: `?${new URLSearchParams({ title: got.title ?? "", text: got.text ?? "" })}`, files, skipped });
  };
  const safe = () => void drain().catch((e) => logDiag("warn", "plans", "odbiór pliku niedostępny", e)); // starszy APK bez wtyczki
  await OpenFile.addListener("file", safe);
  safe();
}

import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { toast } from "@/lib/notify";
import { logDiag } from "@/lib/diagnostics";
import { sameOriginFetch } from "@/lib/net/endpoints";

interface OpenFilePlugin {
  take(): Promise<{ path?: string; name?: string; error?: "size" | "read" }>;
  done(options: { path: string }): Promise<void>;
  addListener(event: "file", listener: () => void): Promise<PluginListenerHandle>;
}

/** Wtyczka z `android/app/src/main/java/pl/kaczy/notki/OpenFilePlugin.java`. Moduł wczytywany tylko w powłoce. */
const OpenFile = registerPlugin<OpenFilePlugin>("OpenFile");

/**
 * APK: PDF albo DXF otwarty lub udostępniony z innej aplikacji. Plik czeka po stronie telefonu, aż aplikacja się
 * wczyta; tu trafia do pamięci, a kopia na dysku znika. Rodzaj pliku sprawdza „Nowa analiza” po bajtach.
 */
export async function startOpenFiles(onFile: (file: File) => void): Promise<void> {
  const drain = async () => {
    const got = await OpenFile.take();
    if (got.error) {
      toast.error(got.error === "size" ? "Plik jest za duży" : "Nie udało się otworzyć pliku", {
        description: got.error === "size" ? "Plany przyjmują PDF do 50 MB i DXF do 80 MB." : "Zapisz go w telefonie i spróbuj jeszcze raz.",
      });
      return;
    }
    const path = got.path;
    if (!path) return;
    try {
      const res = await sameOriginFetch(Capacitor.convertFileSrc(path));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      onFile(new File([blob], got.name || "Plan", { type: blob.type }));
    } catch (e) {
      logDiag("warn", "plans", "plik z innej aplikacji", e);
      toast.error("Nie udało się otworzyć pliku", { description: "Spróbuj jeszcze raz." });
    } finally {
      void OpenFile.done({ path }).catch(() => undefined);
    }
  };
  const safe = () => void drain().catch((e) => logDiag("warn", "plans", "odbiór pliku niedostępny", e)); // starszy APK bez wtyczki
  await OpenFile.addListener("file", safe);
  safe();
}

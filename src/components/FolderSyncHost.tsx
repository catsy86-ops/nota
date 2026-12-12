import { useEffect } from "react";
import { useFeatureFlags } from "@/lib/featureFlags";

/**
 * Faza 7: harmonogram synchronizacji folderu `.md` — tylko przy włączonej fladze. Moduł ładuje się leniwie,
 * więc paczka startowa nie rośnie (zasada przekrojowa 1).
 */
export function FolderSyncHost() {
  const on = useFeatureFlags().diskFolder;
  useEffect(() => {
    if (!on) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void import("@/lib/folderSync/controller").then((m) => { if (!cancelled) stop = m.startFolderSync(); });
    return () => { cancelled = true; stop?.(); };
  }, [on]);
  return null;
}

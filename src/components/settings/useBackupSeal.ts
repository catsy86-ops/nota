import { useCallback, useEffect, useState } from "react";
import { backupSealFlag, readBackupKey } from "@/lib/backup/backupKey";

/** `broken`: szyfrowanie włączone, a klucza nie ma — kopie się nie robią, dopóki nie ustawi się hasła od nowa. */
type SealState = "off" | "on" | "broken";

export function useBackupSeal() {
  const [state, setState] = useState<SealState>(() => (backupSealFlag() ? "on" : "off"));
  const refresh = useCallback(() => readBackupKey().then((k) => setState(k ? "on" : "off"), () => setState("broken")), []);
  useEffect(() => { void refresh(); }, [refresh]);
  return { state, refresh };
}

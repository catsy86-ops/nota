import { useEffect, useState } from "react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { clearNotifyLog, NOTIFY_EVENT_LABEL, NOTIFY_SOURCE_LABEL, readNotifyLog, type NotifyLogEntry } from "@/lib/push/history";
import { requestSettingsOpenPath } from "@/lib/settingsOpenPath";

/**
 * C4 planu powiadomień: ostatnie 50 powiadomień na tym urządzeniu, najnowsze na górze — kiedy, co, skąd i co z nim
 * zrobiono. Wiersz z adresem otwiera notatkę albo widok, z którego przyszło. Zwinięte, bo to narzędzie diagnozy.
 */
export function NotifyHistory() {
  const [log, setLog] = useState<NotifyLogEntry[] | null>(null);

  useEffect(() => {
    let live = true;
    const load = () => { if (document.visibilityState === "visible") void readNotifyLog().then((l) => { if (live) setLog(l); }); };
    load();
    document.addEventListener("visibilitychange", load);
    return () => { live = false; document.removeEventListener("visibilitychange", load); };
  }, []);

  const rows = log ? [...log].reverse() : [];
  return (
    <details className="disclosure group" data-testid="notify-history">
      <summary className="cursor-pointer text-sm font-medium coarse:min-h-11 coarse:flex coarse:items-center">
        Historia powiadomień{log ? ` (${log.length})` : ""}
      </summary>
      <div className="mt-2 space-y-2">
        {log && rows.length === 0 && <p className="ui-meta">Na tym urządzeniu nie było jeszcze powiadomień.</p>}
        {rows.length > 0 && (
          <ul className="divide-y divide-border/50">
            {rows.map((e, i) => {
              const meta = `${format(e.at, "dd.MM HH:mm")} · ${NOTIFY_EVENT_LABEL[e.ev]} · ${NOTIFY_SOURCE_LABEL[e.src]}`;
              return (
                <li key={`${e.at}-${i}`}>
                  {e.url ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="pressable h-auto w-full flex-col items-start gap-0 px-1 py-1.5 text-left font-normal coarse:min-h-11"
                      onClick={() => requestSettingsOpenPath(e.url!)}
                    >
                      <span className="block w-full truncate text-sm">{e.title || "Bez tytułu"}</span>
                      <span className="ui-meta block">{meta}</span>
                    </Button>
                  ) : (
                    <div className="py-1.5">
                      <span className="block truncate text-sm">{e.title || "Bez tytułu"}</span>
                      <span className="ui-meta block">{meta}</span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {rows.length > 0 && (
          <Button type="button" size="sm" variant="ghost" className="pressable" onClick={() => void clearNotifyLog().then(() => setLog([]))}>
            Wyczyść historię
          </Button>
        )}
        <p className="ui-meta">Tylko na tym urządzeniu, bez treści notatek. Alarmy telefonu: przyciski i stuknięcia oraz powiadomienia zastane w zasobniku przy otwarciu.</p>
      </div>
    </details>
  );
}

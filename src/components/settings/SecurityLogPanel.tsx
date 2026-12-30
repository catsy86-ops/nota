import { dateTimeDMon } from "@/lib/dateFormat";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { getSecurityEvents, type SecurityEvent } from "@/lib/diagnostics";
import { SECURITY_KIND_TEXT } from "./securityKindText";

const fmt = (at: number) => dateTimeDMon(new Date(at));

export function SecurityLogPanel({ events = getSecurityEvents() }: { events?: readonly SecurityEvent[] }) {
  const [all, setAll] = useState(false);
  if (events.length === 0) {
    return <p className="ui-hint" data-testid="security-log-empty">Brak zdarzeń — na tym urządzeniu nic nie zostało zablokowane ani odrzucone.</p>;
  }
  const newest = [...events].reverse();
  const shown = all ? newest : newest.slice(0, 5);
  return (
    <div className="space-y-2" data-testid="security-log">
      <ul className="space-y-1.5 text-sm">
        {shown.map((e) => (
          <li key={`${e.at}-${e.kind}`} className="grid grid-cols-[auto_1fr] gap-x-3">
            <span className="ui-meta tabular-nums">{fmt(e.at)}</span>
            <span>
              {SECURITY_KIND_TEXT[e.kind] ?? e.kind}
              {e.count > 1 && <span className="ui-meta"> × {e.count}</span>}
              {e.detail && <span className="block break-all font-mono text-xs text-muted-foreground">{e.detail}</span>}
            </span>
          </li>
        ))}
      </ul>
      {newest.length > 5 && (
        <Button type="button" variant="link" size="sm" className="h-auto px-0" onClick={() => setAll((v) => !v)}>
          {all ? "Pokaż ostatnie 5" : `Pokaż wszystkie (${newest.length})`}
        </Button>
      )}
      <p className="ui-hint">Zapis zostaje tylko na tym urządzeniu. Trafia do raportu diagnostycznego, jeśli go wyślesz.</p>
    </div>
  );
}

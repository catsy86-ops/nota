import { useEffect, useState } from "react";
import type { DxfSource } from "@/lib/plans/model";
import type { DxfResult } from "@/lib/plans/dxf/parse";

/**
 * Rysunek DXF analizy (z pamięci sesji — parsowanie raz): warstwy do panelu „Warstwy”, wstawienia bloków i odcinki
 * warstw do „Z rysunku” (P8). `null` — wczytywanie albo pliku nie ma tu.
 */
export function useDxfResult(source: DxfSource | null): DxfResult | null {
  const [state, setState] = useState<{ ref: string; result: DxfResult | null } | null>(null);
  const ref = source?.ref ?? "";
  useEffect(() => {
    if (!source) return;
    let live = true;
    void import("@/lib/plans/dxf/dxfClient").then((c) => c.loadDxfSource(source)).then((r) => { if (live) setState({ ref: source.ref, result: r }); });
    return () => { live = false; };
    // Źródło zmienia tożsamość przy każdej zmianie analizy — zależy od pliku.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref]);
  return state?.ref === ref ? state.result : null;
}

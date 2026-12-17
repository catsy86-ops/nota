import { useEffect, useState } from "react";
import type { DxfSource } from "@/lib/plans/model";
import type { DxfLayer } from "@/lib/plans/dxf/parse";

/** Warstwy rysunku DXF analizy (z pamięci sesji — parsowanie raz). `null` — wczytywanie albo pliku nie ma tu. */
export function useDxfLayers(source: DxfSource | null): DxfLayer[] | null {
  const [state, setState] = useState<{ ref: string; layers: DxfLayer[] | null } | null>(null);
  const ref = source?.ref ?? "";
  useEffect(() => {
    if (!source) return;
    let live = true;
    void import("@/lib/plans/dxf/dxfClient").then((c) => c.loadDxfSource(source)).then((r) => { if (live) setState({ ref: source.ref, layers: r?.layers ?? null }); });
    return () => { live = false; };
    // Źródło zmienia tożsamość przy każdej zmianie analizy — zależy od pliku.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref]);
  return state?.ref === ref ? state.layers : null;
}


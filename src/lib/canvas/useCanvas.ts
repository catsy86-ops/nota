import { useEffect, useState } from "react";
import { yjsStore } from "@/lib/yjsStore";
import { listCanvases, observeCanvas, observeCanvasList, readCanvas, type CanvasMeta } from "./yCanvas";
import type { CanvasData } from "./model";

/** Lista kanw na żywo (też zmiany z innych urządzeń). */
export function useCanvasList(): CanvasMeta[] {
  const [list, setList] = useState<CanvasMeta[]>(() => listCanvases(yjsStore.doc));
  useEffect(() => observeCanvasList(yjsStore.doc, () => setList(listCanvases(yjsStore.doc))), []);
  return list;
}

/** Zawartość jednej kanwy na żywo; `null` — kanwy nie ma (usunięta na innym urządzeniu). */
export function useCanvasData(id: string | null): CanvasData | null {
  const [data, setData] = useState<{ id: string | null; data: CanvasData | null }>(() => ({ id, data: id ? readCanvas(yjsStore.doc, id) : null }));
  // Inna kanwa: odczyt w renderze (korekta stanu), nie setState w efekcie.
  if (data.id !== id) setData({ id, data: id ? readCanvas(yjsStore.doc, id) : null });
  useEffect(() => {
    if (!id) return;
    return observeCanvas(yjsStore.doc, id, () => setData({ id, data: readCanvas(yjsStore.doc, id) }));
  }, [id]);
  return data.data;
}

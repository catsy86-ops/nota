import { useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { NoteImage } from "@/components/NoteImage";
import { Button } from "@/components/ui/button";
import { haptic } from "@/lib/haptics";
import { prepareImage } from "@/lib/imagePrepare";
import { imageStore } from "@/lib/imageStore";
import { patchCircuit } from "@/lib/study/measureStore";
import type { CircuitTest } from "@/lib/study/measure";
import { toastWithUndo } from "@/lib/undoToast";
import { PhotoGalleryDialog } from "./PhotoGallery";
import { photoSaveFailed } from "./useJournalPhotoEdits";

/** Zdjęcie ekranu miernika przy obwodzie (E4): dowód odczytu, na końcu PDF protokołu. Jedno na obwód. */
export function MeterPhoto({ site, circuit: c }: { site: string; circuit: CircuitTest }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const photo = c.photo;

  async function add(file: File) {
    setBusy(true);
    try {
      const prepared = await prepareImage(file);
      if (!prepared) { toast.error("Zdjęcie jest za duże albo nie da się go odczytać"); return; }
      const ref = await imageStore.putBlob(prepared);
      if (patchCircuit(site, c.id, { photo: ref })) haptic("success");
      else toast.error("Tego obwodu już nie ma", { description: "Zdjęcia nie zapisano." });
    } catch (err) {
      photoSaveFailed(err, { run: () => void add(file) });
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    if (!photo) return;
    patchCircuit(site, c.id, { photo: undefined });
    toastWithUndo("Usunięto zdjęcie miernika", () => { if (!patchCircuit(site, c.id, { photo })) throw new Error("Obwód usunięty"); });
  }

  return (
    <div className="flex items-center gap-2" role="group" aria-label="Zdjęcie miernika">
      <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" tabIndex={-1} aria-hidden data-testid="meter-photo-input"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void add(f); }} />
      {photo && (
        <button type="button" onClick={() => setZoomed(true)} aria-label={`Pokaż zdjęcie miernika: ${c.name}`} className="pressable shrink-0 rounded-field outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
          <NoteImage thumb imageRef={photo} alt="" className="size-14 rounded-field object-cover" placeholderClassName="size-14 rounded-field" />
        </button>
      )}
      <Button type="button" variant="outline" size="sm" loading={busy} disabled={busy} onClick={() => input.current?.click()} className="coarse:min-w-fit">
        <Camera className="size-4" aria-hidden />{photo ? "Zrób nowe" : "Zdjęcie miernika"}
      </Button>
      {photo && (
        <Button type="button" variant="ghost" size="icon" onClick={remove} aria-label="Usuń zdjęcie miernika" className="text-muted-foreground"><Trash2 className="size-4" aria-hidden /></Button>
      )}
      <PhotoGalleryDialog zoom={zoomed && photo ? { refs: [photo], index: 0 } : null} label={`Zdjęcie miernika: ${c.name}`} onIndex={() => {}} onClose={() => setZoomed(false)} />
    </div>
  );
}

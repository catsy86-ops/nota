import { useState } from "react";
import { FileImage } from "lucide-react";
import { toast } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { downloadBlob } from "@/lib/downloadBlob";
import { imageStore } from "@/lib/imageStore";
import { ensureCompany } from "@/lib/study/company";
import { pdfFailed } from "@/lib/study/pdfOffline";
import type { Room } from "@/lib/study/points";
import type { SiteInfo } from "@/lib/study/sites";
import { buildRoutesDoc, type WallShots } from "@/lib/study/wallPhotos";

/** PDF „Trasy przed zakryciem” dla klienta: zapis na urządzeniu albo wysłanie. */
export function RoutesPdfMenu({ site, rooms, shots }: { site: SiteInfo; rooms: readonly Room[]; shots: WallShots }) {
  const [busy, setBusy] = useState(false);
  async function make(mode: "save" | "share") {
    setBusy(true);
    try {
      const company = await ensureCompany();
      if (company === null) return;
      const [{ blobToDataUrl, sharePdf, skippedPhotosNote }, { buildRoutesPdf, ROUTES_PHOTO_MAX_SIDE, routesPdfName }, { makeThumbnail }] = await Promise.all([import("@/lib/study/pdfWriter"), import("@/lib/study/routesPdf"), import("@/lib/study/photoShrink")]);
      const doc = buildRoutesDoc(site, rooms, shots, Date.now());
      const images = new Map<string, string>();
      let noFile = 0;
      for (const { ref } of doc.rooms.flatMap((r) => r.photos)) {
        if (images.has(ref)) continue;
        const rec = await imageStore.get(ref);
        if (!rec) { noFile++; continue; }
        const blob = new Blob([rec.bytes], { type: rec.type });
        // Zmniejszone i po jednym: kilkadziesiąt zdjęć po 2 MB nie mieści się w pamięci słabszego telefonu.
        images.set(ref, await blobToDataUrl((await makeThumbnail(blob, ROUTES_PHOTO_MAX_SIDE).catch(() => null)) ?? blob));
      }
      const blob = await buildRoutesPdf(doc, { company, images });
      const file = routesPdfName(site.name);
      if (mode === "save" && await downloadBlob(blob, file) !== "saved") return;
      if (mode === "save" || await sharePdf(blob, file) === "downloaded") toast.success("Zapisano zdjęcia tras PDF");
      const skipped = [skippedPhotosNote(noFile, 0), doc.left > 0 ? `Za dużo zdjęć na jeden PDF, pominięto: ${doc.left}.` : ""].filter(Boolean).join(" ");
      if (skipped) toast.warning(skipped);
    } catch {
      pdfFailed("Nie udało się przygotować PDF ze zdjęciami tras");
    } finally {
      setBusy(false);
    }
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" loading={busy} disabled={busy} className="w-full coarse:h-11"><FileImage className="size-4" aria-hidden />Zdjęcia tras dla klienta</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-56">
        <DropdownMenuItem onSelect={() => void make("save")} className="coarse:min-h-11">Zapisz PDF</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void make("share")} className="coarse:min-h-11">Wyślij PDF</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

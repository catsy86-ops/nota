import { useState } from "react";
import { Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { dateDmy } from "@/lib/dateFormat";
import { downloadBlob } from "@/lib/downloadBlob";
import { buildBoardSheet } from "@/lib/study/board";
import type { BoardFormat } from "@/lib/study/boardPdf";
import { getSiteMeasure } from "@/lib/study/measureStore";
import { pdfFailed } from "@/lib/study/pdfOffline";
import type { SiteInfo } from "@/lib/study/sites";

const FORMATS: readonly { id: BoardFormat; label: string; done: string }[] = [
  { id: "a5", label: "Lista na drzwiczki, A5", done: "Zapisano opis rozdzielnicy PDF" },
  { id: "a4", label: "Lista na drzwiczki, A4", done: "Zapisano opis rozdzielnicy PDF" },
  { id: "labels", label: "Paski etykiet pod aparaty", done: "Zapisano etykiety rozdzielnicy PDF" },
];

const today = () => dateDmy(Date.now());

/** Opis rozdzielnicy do druku (E2): lista na drzwiczki albo paski etykiet. */
export function BoardPrintMenu({ site, canPrint }: { site: SiteInfo; /** Zapisuje pole z fokusem; `false` = zła treść w polu. */ canPrint: () => boolean }) {
  const [busy, setBusy] = useState(false);
  async function print({ id, done }: (typeof FORMATS)[number]) {
    if (!canPrint()) return;
    setBusy(true);
    try {
      const { buildBoardPdf, boardPdfName } = await import("@/lib/study/boardPdf");
      const sheet = buildBoardSheet(site, getSiteMeasure(site.id).circuits, today());
      if (await downloadBlob(await buildBoardPdf(sheet, id), boardPdfName(site.name, id)) === "saved") toast.success(done);
    } catch {
      pdfFailed("Nie udało się przygotować opisu rozdzielnicy");
    } finally {
      setBusy(false);
    }
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" loading={busy} disabled={busy} className="w-full coarse:h-11"><Printer className="size-4" aria-hidden />Opis rozdzielnicy</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-56">
        {FORMATS.map((f) => <DropdownMenuItem key={f.id} onSelect={() => void print(f)} className="coarse:min-h-11">{f.label}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

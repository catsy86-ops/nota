import { Button } from "@/components/ui/button";
import { CalendarArrowDown, FileSpreadsheet, Image as ImageIcon, Printer, Share2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { ImageTheme } from "@/lib/shifts/monthImageDraw";
import { TOOLBAR_BTN } from "./shiftControlStyles";


const IMAGE_THEME_LABEL: Record<ImageTheme, string> = { light: "jasny", dark: "ciemny", style: "aktywny styl" };

interface ShiftExportHandlers {
  onCsv: () => void;
  onSiteCsv: () => void;
  onIcs: () => void;
  /** Wydruk miesiąca albo PDF z okna druku (K4). */
  onPrint: () => void;
  /** Motyw `undefined` = motyw ustawiony w pasku. */
  onImage: (theme?: ImageTheme) => void;
}

/** Telefon: wszystkie eksporty w jednym menu „Udostępnij” (K-…, G3.2). */
export function ShiftExportMenu({ onCsv, onSiteCsv, onIcs, onPrint, onImage }: ShiftExportHandlers) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" className={TOOLBAR_BTN}>
          <Share2 className="size-4" /> Udostępnij
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem onSelect={() => onCsv()}>
          <FileSpreadsheet className="size-4 mr-2" aria-hidden /> Karta czasu (.csv)
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onSiteCsv()}>
          <FileSpreadsheet className="size-4 mr-2" aria-hidden /> Godziny na budowach (.csv)
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onIcs()}>
          <CalendarArrowDown className="size-4 mr-2" aria-hidden /> Do kalendarza (.ics)
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onPrint()}>
          <Printer className="size-4 mr-2" aria-hidden /> Drukuj albo PDF
        </DropdownMenuItem>
        {(["light", "dark", "style"] as const).map((t) => (
          <DropdownMenuItem key={t} onSelect={() => { onImage(t); }}>
            <ImageIcon className="size-4 mr-2" aria-hidden /> Obraz miesiąca — {IMAGE_THEME_LABEL[t]} (.png)
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Komputer: eksporty w pasku z wyborem motywu obrazu. */
export function ShiftExportToolbar({ imageTheme, onImageTheme, onCsv, onSiteCsv, onIcs, onPrint, onImage }: ShiftExportHandlers & { imageTheme: ImageTheme; onImageTheme: (t: ImageTheme) => void }) {
  return (
    <>
      <Button type="button" onClick={onCsv}
        variant="ghost" className={TOOLBAR_BTN}>
        <FileSpreadsheet className="size-4" /> Karta czasu (.csv)
      </Button>
      <Button type="button" onClick={onSiteCsv}
        variant="ghost" className={TOOLBAR_BTN}>
        <FileSpreadsheet className="size-4" /> Godziny na budowach (.csv)
      </Button>
      <Button type="button" onClick={onIcs}
        variant="ghost" className={TOOLBAR_BTN}>
        <CalendarArrowDown className="size-4" /> Do kalendarza (.ics)
      </Button>
      <Button type="button" onClick={onPrint}
        variant="ghost" className={TOOLBAR_BTN}>
        <Printer className="size-4" /> Drukuj albo PDF
      </Button>
      <select aria-label="Motyw obrazu miesiąca" value={imageTheme} onChange={(e) => onImageTheme(e.target.value as ImageTheme)}
        className="h-9 coarse:h-11 rounded-control border border-input bg-background px-2 text-sm">
        {(["light", "dark", "style"] as const).map((t) => <option key={t} value={t}>{IMAGE_THEME_LABEL[t]}</option>)}
      </select>
      <Button type="button" onClick={() => onImage()}
        variant="ghost" className={TOOLBAR_BTN}>
        <ImageIcon className="size-4" /> Obraz miesiąca (.png)
      </Button>
    </>
  );
}

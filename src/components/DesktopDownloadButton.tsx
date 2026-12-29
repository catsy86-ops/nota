import { Suspense, useState } from "react";
import { Monitor } from "lucide-react";
import { lazyPart } from "@/lib/lazyOptional";
import { isPackagedApp } from "@/lib/native/platform";
import { SidebarRow } from "@/components/sidebar/SidebarRow";

/** Kroki i link do pliku — poza paczką startową, jak `ApkDownloadDialog`. */
const DesktopDownloadDialog = lazyPart(() => import("@/components/DesktopDownloadDialog"));

/** Pobranie aplikacji na komputer; tylko w przeglądarce na Windows, bo plik jest dla Windows. */
export function DesktopDownloadButton() {
  const [open, setOpen] = useState(false);
  if (isPackagedApp() || !/Windows NT/.test(navigator.userAgent)) return null;
  return (
    <>
      <div data-testid="desktop-download">
        <SidebarRow icon={<Monitor className="size-icon-nav text-primary-ink" />} label="Pobierz na komputer" onClick={() => setOpen(true)} />
      </div>
      {open && <Suspense fallback={null}><DesktopDownloadDialog onClose={() => setOpen(false)} /></Suspense>}
    </>
  );
}

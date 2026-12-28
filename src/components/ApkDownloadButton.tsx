import { Suspense, useState } from "react";
import { Smartphone } from "lucide-react";
import { lazyPart } from "@/lib/lazyOptional";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import { isNativeShell } from "@/lib/native/platform";
import { SidebarRow } from "@/components/sidebar/SidebarRow";
import { Button } from "@/components/ui/button";
import { InstallTile } from "@/components/InstallAppButton";

/** Kroki i link do pliku — poza paczką startową, jak `InstallHelpDialog`. */
const ApkDownloadDialog = lazyPart(() => import("@/components/ApkDownloadDialog"));

/**
 * Pobranie aplikacji na Androida, obok „Zainstaluj” (PWA). Zostaje także po zainstalowaniu PWA, bo APK daje więcej:
 * przypomnienia przy zamkniętej aplikacji. Na iPhonie i w samym APK nie ma go wcale.
 */
export function ApkDownloadButton({ variant = "row" }: { /** „compact” — w banerze instalacji, tylko na Androidzie. */ variant?: "row" | "tile" | "compact" }) {
  const { isIos, isAndroid } = usePwaInstall();
  const [open, setOpen] = useState(false);
  if (isIos || isNativeShell() || (variant === "compact" && !isAndroid)) return null;

  return (
    <>
      {variant === "compact" ? (
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} aria-label="Pobierz APK" className="shrink-0 coarse:h-11">APK</Button>
      ) : variant === "tile" ? (
        <InstallTile Icon={Smartphone} label="Pobierz APK" onClick={() => setOpen(true)} />
      ) : (
        <SidebarRow icon={<Smartphone className="size-icon-nav text-primary-ink" />} label="Pobierz na Androida (APK)" onClick={() => setOpen(true)} />
      )}
      {open && <Suspense fallback={null}><ApkDownloadDialog onClose={() => setOpen(false)} /></Suspense>}
    </>
  );
}

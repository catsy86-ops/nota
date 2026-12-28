import { Suspense, useState } from "react";
import { lazyPart } from "@/lib/lazyOptional";
import { Download, type LucideIcon } from "lucide-react";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { SidebarRow } from "@/components/sidebar/SidebarRow";

interface InstallAppButtonProps {
  /** "row" = sidebar-style row, "tile" = bottom-sheet tile, "compact" = one-line banner row */
  variant?: "row" | "tile" | "compact";
  onDone?: () => void;
  className?: string;
}

/** Kafel w arkuszu „Więcej”, wspólny z pobraniem APK (`ApkDownloadButton`). */
export function InstallTile({ Icon, label, onClick, className }: { Icon: LucideIcon; label: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "pressable relative flex flex-col items-center gap-1.5 p-3 rounded-card bg-muted/50 hover:bg-muted transition-colors border border-border/50",
        className
      )}
    >
      <span className="size-10 rounded-card bg-background flex items-center justify-center text-primary-ink">
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="text-xs font-medium font-display text-foreground">{label}</span>
    </button>
  );
}

/** Kroki instalacji ręcznej potrzebne są rzadko i raz — poza paczką startową. */
const InstallHelpDialog = lazyPart(() => import("@/components/InstallHelpDialog"));

/**
 * PWA install entry point. Shows the native install prompt where supported,
 * manual steps everywhere else, and hides itself once the app is installed.
 */
export function InstallAppButton({ variant = "row", onDone, className }: InstallAppButtonProps) {
  const { canInstall, isInstalled, isIos, isAndroid, hasNativePrompt, install } = usePwaInstall();
  const [helpOpen, setHelpOpen] = useState(false);

  if (isInstalled || !canInstall) return null;

  const handleClick = async () => {
    if (!hasNativePrompt) {
      setHelpOpen(true);
      return;
    }
    const outcome = await install();
    if (outcome === "accepted") {
      toast.success("Zainstalowano aplikację", { description: "NOTKI są teraz na ekranie głównym." });
      onDone?.();
    }
  };

  const button =
    variant === "compact" ? (
      <button
        onClick={handleClick}
        className={cn("pressable flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-card pl-3 text-left text-sm font-semibold font-display text-primary-ink outline-hidden focus-visible:ring-2 focus-visible:ring-ring", !isIos && "whitespace-nowrap", className)}
      >
        <Download aria-hidden className="size-4 shrink-0" />
        {/* Dłuższy napis na iPhonie łamie się na dwa wiersze: z krzyżykiem obok nie mieści się w jednym. */}
        {isIos ? <span className="min-w-0 leading-tight">Nie strać notatek: dodaj do ekranu</span> : "Zainstaluj NOTKI"}
        {/* Dopisek tylko tam, gdzie zmieści się w tym samym wierszu. */}
        {!isIos && <span className="hidden font-sans font-normal text-muted-foreground min-[420px]:inline">działa bez internetu</span>}
      </button>
    ) : variant === "tile" ? (
      <InstallTile Icon={Download} label="Zainstaluj" onClick={handleClick} className={className} />
    ) : (
      // Zwykły wiersz paska — cichy jak reszta; ikona w kolorze podpowiada akcję.
      <SidebarRow
        icon={<Download className="size-icon-nav text-primary-ink" />}
        label="Zainstaluj aplikację"
        onClick={handleClick}
        className={className}
      />
    );

  return (
    <>
      {button}
      {helpOpen && <Suspense fallback={null}><InstallHelpDialog isIos={isIos} isAndroid={isAndroid} onClose={() => setHelpOpen(false)} /></Suspense>}
    </>
  );
}

import { useRef } from "react";
import { Camera } from "lucide-react";
import { enqueuePhoto } from "@/lib/study/photoQueue";

/**
 * Pływający przycisk „Zdjęcie” na osi dziennika (P2.1): jedno stuknięcie otwiera aparat i zdjęcie
 * od razu staje się wpisem wybranej budowy. Bez budowy w filtrach otwiera zwykły arkusz wpisu,
 * bo nie wiadomo, do której budowy zdjęcie należy. Na komputerze schowany: jest „Wpis” w nagłówku.
 * Przy przewijaniu w dół znika razem z górnym paskiem (`header-hidden` z `AppHeader`), bo zasłaniał tekst i menu wpisu.
 * Cichy, bez koloru akcentu: główny „+” w dolnej nawigacji zostaje jedynym jaskrawym przyciskiem.
 */
export function JournalPhotoButton({ siteName, onNoSite }: { siteName: string | null; onNoSite: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const label = siteName ? `Zdjęcie do wpisu: ${siteName}` : "Zdjęcie do nowego wpisu";

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file && siteName) void enqueuePhoto(file, siteName);
        }}
      />
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={() => (siteName ? input.current?.click() : onNoSite())}
        className="pressable transition in-[.header-hidden]:not-focus-visible:pointer-events-none in-[.header-hidden]:not-focus-visible:translate-y-24 in-[.header-hidden]:not-focus-visible:opacity-0 fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+96px)] z-raised flex size-12 items-center justify-center rounded-full border border-border bg-card text-primary-ink shadow-elevation-2 coarse:h-14 coarse:w-14 md:hidden"
      >
        <Camera className="size-5" aria-hidden />
      </button>
    </>
  );
}

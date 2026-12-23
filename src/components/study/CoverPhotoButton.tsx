import { useRef } from "react";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { enqueuePhoto } from "@/lib/study/photoQueue";
import { COVER_CAPTION, COVER_STAGE_ID } from "@/lib/study/coverPhotos";

/**
 * „Zrób zdjęcia” przed zakryciem (P2.2): aparat i nowy wpis budowy przypięty do etapu „Zakrycie”
 * z podpisem „Przed zakryciem”. Ten sam wpis trafi do protokołu pod etapem, z datą.
 */
export function CoverPhotoButton({ siteName }: { siteName: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        data-testid="cover-photo-input"
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void enqueuePhoto(file, siteName, { stage: COVER_STAGE_ID, caption: COVER_CAPTION, ok: `Zdjęcie przed zakryciem: ${siteName}` });
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={`Zrób zdjęcia przed zakryciem: ${siteName}`}
        onClick={() => input.current?.click()}
        className="max-w-full coarse:min-h-11"
      >
        <Camera className="mr-1.5 size-4" aria-hidden />Zrób zdjęcia
      </Button>
    </>
  );
}

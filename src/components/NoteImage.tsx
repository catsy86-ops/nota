import { ImageOff } from "lucide-react";
import { useImageUrl } from "@/hooks/useImageUrl";
import type { ThumbSize } from "@/lib/imageStore";
import { cn } from "@/lib/utils";

interface Props {
  /** Klucz z `imageStore` (albo data URL — np. obraz sprzed migracji). */
  imageRef: string;
  className?: string;
  /** Klasy kafla zastępczego, gdy obraz nie ma naturalnej wysokości (np. w siatce kart). */
  placeholderClassName?: string;
  loading?: "lazy" | "eager";
  /** Opis dla czytnika ekranu; pusty = obraz dekoracyjny. */
  alt?: string;
  /** Miniatura w rozmiarze miejsca (paski i listy, `"md"` kafel, `"lg"` okładka) — nie czyta pełnych bajtów oryginału. */
  thumb?: ThumbSize;
}

/** Obraz notatki z `imageStore`; kafel zastępczy, gdy bajty jeszcze nie dotarły na to urządzenie. */
export function NoteImage({ imageRef, className, placeholderClassName, loading = "lazy", alt = "", thumb }: Props) {
  const url = useImageUrl(imageRef, thumb ?? false);
  if (url) return <img src={url} alt={alt} className={className} loading={loading} decoding="async" />;
  return (
    <div
      role="img"
      aria-label={url === null ? "Obraz jeszcze nie dotarł na to urządzenie" : "Wczytywanie obrazu"}
      title={url === null ? "Obraz jeszcze nie dotarł na to urządzenie" : undefined}
      className={cn("flex items-center justify-center bg-muted/60 text-muted-foreground", className, placeholderClassName)}
    >
      {url === null && <ImageOff className="size-5 opacity-60" aria-hidden />}
    </div>
  );
}

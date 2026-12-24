import { lazy, useEffect, type ComponentType } from "react";
import { toast } from "@/lib/notify";

/**
 * `React.lazy` dla dodatków, bez których widok działa dalej (np. Faza 9: podobne notatki, podpowiedź w Skrzynce).
 * Chunk spoza precache nie pobierze się offline — wtedy dodatek po prostu się nie pokazuje, zamiast rzucać do
 * najbliższej granicy błędu (Ustawienia, czytnik albo cała aplikacja z ekranem resetu).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- jak w sygnaturze `React.lazy`
export function lazyOptional<C extends ComponentType<any>>(load: () => Promise<{ default: C }>) {
  return lazy(() => load().catch(() => ({ default: (() => null) as unknown as C })));
}

function PartMissing() {
  useEffect(() => {
    toast.error("Nie wczytała się ta część aplikacji", { id: "part-missing", description: "Sprawdź połączenie i odśwież stronę. Notatki są bezpieczne." });
  }, []);
  return null;
}

/** Część potrzebna do działania (okno terminu, lista plików): gdy się nie pobierze, mówi o tym dymek, a reszta ekranu zostaje. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- jak w sygnaturze `React.lazy`
export function lazyPart<C extends ComponentType<any>>(load: () => Promise<{ default: C }>) {
  return lazy(() => load().catch(() => ({ default: PartMissing as unknown as C })));
}

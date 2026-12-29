import { Fragment } from "react";
import { matchParts } from "@/lib/searchHighlight";
import { cn } from "@/lib/utils";

/** Tekst z zaznaczonymi trafieniami wyszukiwania; bez fraz zwraca zwykły tekst. */
export function Marked({ text, terms, markClassName }: { text: string; terms: readonly string[]; markClassName?: string }) {
  return (
    <>
      {matchParts(text, terms).map((p, i) =>
        p.hit
          ? <mark key={i} className={cn("rounded bg-primary/25 px-0.5 text-foreground", markClassName)}>{p.text}</mark>
          : <Fragment key={i}>{p.text}</Fragment>,
      )}
    </>
  );
}
